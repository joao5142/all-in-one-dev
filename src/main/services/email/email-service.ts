import tls from 'node:tls'
import { ImapFlow, type FetchMessageObject, type MessageStructureObject } from 'imapflow'
import PostalMime, { type Address, type Email } from 'postal-mime'
import {
  EMAIL_PAGE,
  type EmailAccount,
  type EmailAccountInput,
  type EmailHeader,
  type EmailList,
  type EmailMessage,
  type EmailPast,
  isAutomatic,
  isEmailAddress,
  snippetOf,
} from '../../../shared/email'
import { safeFileName } from '../../../shared/transfer'
import type { EmailAccounts } from './email-accounts'

/** Conexão parada: fecha. Abrir de novo custa um segundo; deixar aberta ocupa o servidor. */
const IDLE_MS = 90_000
const MAX_MESSAGE = 40 * 1024 * 1024
const MAX_INLINE_IMAGE = 3 * 1024 * 1024
const MAX_LIST = 500
const MAX_PAST = 6
/** Quanto baixar de cada mensagem para o trecho: o HTML gasta mais antes de chegar no texto. */
const SNIPPET_TEXT = 2 * 1024
const SNIPPET_HTML = 12 * 1024
const MAX_SNIPPETS = 3000
const SYSTEM_HEADERS = ['List-Unsubscribe', 'List-Id', 'Auto-Submitted', 'Precedence']

type Server = Pick<EmailAccount, 'host' | 'port' | 'user' | 'email'>

/** Mensagem clara do que deu errado, sem repetir o que o servidor recebeu. */
export function describeImapError(error: unknown): string {
  const e = error as {
    code?: string
    authenticationFailed?: boolean
    message?: string
    responseText?: string
    cert?: { subjectaltname?: string }
  }
  const text = `${e?.code ?? ''} ${e?.message ?? ''}`
  if (e?.authenticationFailed)
    return 'O servidor recusou o usuário ou a senha. No Gmail, use uma senha de app, não a senha da conta.'
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return 'Servidor não encontrado. Confira o endereço e a internet.'
  if (/ECONNREFUSED/.test(text)) return 'O servidor recusou a conexão nesta porta.'
  if (/TIMEOUT|ETIMEDOUT|CONNECT_TIMEOUT/i.test(text)) return 'O servidor demorou demais para responder.'
  if (/ALTNAME/i.test(text)) {
    const names = [...(e?.cert?.subjectaltname ?? '').matchAll(/DNS:([\w.*-]{1,100})/g)]
      .slice(0, 2)
      .map((m) => m[1])
    const owner = names.length ? ` Ele é de ${names.join(' e ')}.` : ''
    return `O certificado não é deste endereço, então a conexão foi recusada.${owner} Confira o servidor nas instruções do seu provedor de e-mail.`
  }
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|UNABLE_TO_GET_ISSUER/i.test(text))
    return 'O computador não confia no certificado que chegou, então a conexão foi recusada. Um antivírus ou a rede pode estar no meio da conexão.'
  if (/SSL|TLS|EPROTO|wrong version/i.test(text))
    return 'O servidor não usa TLS nesta porta. O app só conecta com TLS (em geral, a porta 993).'
  return 'Não deu para falar com o servidor de e-mail.'
}

/**
 * As autoridades que o Node traz e as que o sistema aceita, como fazem o navegador e o Outlook.
 * Antivírus e redes de empresa que inspecionam o e-mail usam um certificado próprio, instalado no
 * sistema; só com a lista do Node a conexão era recusada. A conferência continua a mesma.
 */
function trustedAuthorities(): string[] | undefined {
  try {
    return [...tls.getCACertificates('default'), ...tls.getCACertificates('system')]
  } catch {
    return undefined // fica a lista do Node
  }
}

function hasAttachment(node: MessageStructureObject | undefined): boolean {
  if (!node) return false
  if (node.disposition === 'attachment') return true
  return (node.childNodes ?? []).some(hasAttachment)
}

/** A parte com o texto da mensagem: a de texto puro, ou o HTML se só houver ele. */
function textPart(node: MessageStructureObject | undefined): MessageStructureObject | null {
  const all: MessageStructureObject[] = []
  const walk = (n: MessageStructureObject | undefined): void => {
    if (!n || n.disposition === 'attachment') return
    if (/^text\/(plain|html)$/i.test(n.type)) all.push(n)
    n.childNodes?.forEach(walk)
  }
  walk(node)
  return all.find((n) => /plain$/i.test(n.type)) ?? all[0] ?? null
}

const ACCENTS: Record<string, string> = {
  acute: '\u0301', grave: '\u0300', circ: '\u0302', tilde: '\u0303', uml: '\u0308', cedil: '\u0327',
} // prettier-ignore
const SYMBOLS: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', shy: '', zwnj: '', zwj: '', ndash: '–', mdash: '—',
  hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bull: '•', middot: '·', ordm: 'º', ordf: 'ª', copy: '©', reg: '®',
} // prettier-ignore

/** Entidades do HTML, numa passada só. O resultado é mostrado sempre como texto. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x?[\da-f]{1,6}|[a-z]{2,8});/gi, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1))
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
    }
    const accent = /^([a-z])(acute|grave|circ|tilde|uml|cedil)$/i.exec(name)
    if (accent) return `${accent[1]}${ACCENTS[accent[2]!.toLowerCase()]}`.normalize('NFC')
    return SYMBOLS[name.toLowerCase()] ?? whole
  })
}

/** Texto do começo de uma parte. O pedaço pode terminar no meio de uma tag ou de um caractere. */
async function readSnippet(part: MessageStructureObject, data: Buffer): Promise<string> {
  const safe = (v: string | undefined, fallback: string): string =>
    v && /^[\w.:-]{1,40}$/.test(v) ? v : fallback
  const head = `Content-Type: ${part.type}; charset=${safe(part.parameters?.charset, 'utf-8')}\r\nContent-Transfer-Encoding: ${safe(part.encoding, '8bit')}\r\n\r\n`
  const email = await PostalMime.parse(Buffer.concat([Buffer.from(head), data]))
  if (!email.html) return snippetOf(email.text ?? '')
  const html = email.html
    .replace(/<!--[\s\S]*?(-->|$)/g, ' ')
    .replace(/<(style|script|head|title)\b[\s\S]*?(<\/\1\s*>|$)/gi, ' ')
    .replace(/<[^>]*(>|$)/g, ' ')
  return snippetOf(decodeEntities(html))
}

const person = (a: { name?: string; address?: string } | undefined): { name: string; address: string } => ({
  name: (a?.name ?? '').trim().slice(0, 200),
  address: (a?.address ?? '').slice(0, 320),
})

const people = (list: Address[] | undefined): string[] =>
  (list ?? [])
    .flatMap((a) => ('group' in a && a.group ? a.group : [a]))
    .map((a) => person(a))
    .map((a) => (a.name && a.name !== a.address ? `${a.name} <${a.address}>` : a.address))
    .slice(0, 100)

/**
 * Lê as caixas de entrada. Só leitura: a caixa é aberta com EXAMINE, então nem abrir uma
 * mensagem a marca como lida. Sempre TLS com o certificado conferido. Nada vai para o disco:
 * a lista e as mensagens ficam na memória até fechar o app.
 */
export class EmailService {
  private readonly clients = new Map<string, { client: Promise<ImapFlow>; timer: NodeJS.Timeout | null }>()
  private opened: { key: string; email: Email } | null = null
  /** Trechos já lidos, para não baixar de novo a cada atualização. */
  private readonly snippets = new Map<string, string>()

  constructor(
    private readonly accounts: EmailAccounts,
    /** Autoridade extra, só para os testes. */
    private readonly ca?: string,
  ) {}

  private async connect(server: Server, password: string): Promise<ImapFlow> {
    const client = new ImapFlow({
      host: server.host,
      port: server.port,
      secure: true,
      auth: { user: server.user || server.email, pass: password },
      logger: false,
      emitLogs: false,
      disableAutoIdle: true,
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 60_000,
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2', ca: this.ca ?? trustedAuthorities() },
    })
    client.on('error', () => undefined) // o erro chega na chamada em andamento
    try {
      await client.connect()
      await client.mailboxOpen('INBOX', { readOnly: true })
      return client
    } catch (error) {
      client.close()
      throw new Error(describeImapError(error), { cause: error })
    }
  }

  private drop(id: string): void {
    const kept = this.clients.get(id)
    if (!kept) return
    this.clients.delete(id)
    if (kept.timer) clearTimeout(kept.timer)
    void kept.client.then((c) => c.logout().catch(() => c.close())).catch(() => undefined)
  }

  /** Usa a conexão aberta da conta, ou abre uma. Se ela caiu no meio, tenta mais uma vez. */
  private async use<T>(
    account: EmailAccount,
    task: (client: ImapFlow) => Promise<T>,
    retry = true,
  ): Promise<T> {
    let kept = this.clients.get(account.id)
    const reused = !!kept
    if (!kept) {
      kept = {
        client: this.accounts.password(account).then((password) => this.connect(account, password)),
        timer: null,
      }
      this.clients.set(account.id, kept)
    }
    if (kept.timer) clearTimeout(kept.timer)
    kept.timer = null
    try {
      const client = await kept.client
      if (!client.usable) throw new Error('caiu')
      const result = await task(client)
      kept.timer = setTimeout(() => this.drop(account.id), IDLE_MS)
      kept.timer.unref()
      return result
    } catch (error) {
      if (this.clients.get(account.id) === kept) this.drop(account.id)
      if (reused && retry) return this.use(account, task, false)
      throw error instanceof Error && error.cause !== undefined
        ? error
        : error instanceof Error && /senha/i.test(error.message)
          ? error
          : new Error(describeImapError(error), { cause: error })
    }
  }

  /** Testa sem guardar nada. Devolve quantas mensagens há na caixa de entrada. */
  async test(input: EmailAccountInput): Promise<number> {
    const account = this.accounts.check(input)
    const typed = this.accounts.cleanPassword(input)
    let password = typed
    if (!password) {
      // Senha guardada só vale para o servidor em que ela foi guardada.
      const saved = input.id ? await this.accounts.get(input.id) : null
      if (!saved || saved.host !== account.host || saved.port !== account.port)
        throw new Error('Informe a senha.')
      password = await this.accounts.password(saved)
    }
    const client = await this.connect(account, password)
    const count = client.mailbox ? client.mailbox.exists : 0
    void client.logout().catch(() => client.close())
    return count
  }

  /** O começo de cada mensagem nova na lista, juntando as que têm o texto na mesma parte. */
  private async loadSnippets(
    client: ImapFlow,
    accountId: string,
    found: FetchMessageObject[],
  ): Promise<void> {
    const groups = new Map<string, { key: string; maxLength: number; items: FetchMessageObject[] }>()
    for (const m of found) {
      if (this.snippets.has(`${accountId}:${m.uid}`)) continue
      const part = textPart(m.bodyStructure)
      if (!part) continue
      const key = part.part ?? '1'
      const maxLength = /html$/i.test(part.type) ? SNIPPET_HTML : SNIPPET_TEXT
      const group = groups.get(`${key} ${maxLength}`) ?? { key, maxLength, items: [] }
      group.items.push(m)
      groups.set(`${key} ${maxLength}`, group)
    }
    if (this.snippets.size > MAX_SNIPPETS) this.snippets.clear()
    for (const { key, maxLength, items } of groups.values()) {
      const parts = await client.fetchAll(
        items.map((m) => m.uid),
        { uid: true, bodyParts: [{ key, start: 0, maxLength }] },
        { uid: true },
      )
      for (const m of parts) {
        const data = m.bodyParts?.values().next().value
        const part = textPart(items.find((i) => i.uid === m.uid)?.bodyStructure)
        if (data && part)
          this.snippets.set(`${accountId}:${m.uid}`, await readSnippet(part, data).catch(() => ''))
      }
    }
  }

  private header(accountId: string, m: FetchMessageObject): EmailHeader {
    const from = person(m.envelope?.from?.[0])
    const when = m.internalDate ?? m.envelope?.date
    const date = when ? new Date(when) : new Date(0)
    return {
      accountId,
      uid: m.uid,
      from,
      subject: (m.envelope?.subject ?? '').trim().slice(0, 500),
      date: Number.isNaN(date.getTime()) ? new Date(0).toISOString() : date.toISOString(),
      seen: m.flags?.has('\\Seen') ?? false,
      attachments: hasAttachment(m.bodyStructure),
      automatic: isAutomatic(from.address, m.headers?.toString('latin1') ?? ''),
      snippet: this.snippets.get(`${accountId}:${m.uid}`) ?? '',
    }
  }

  private async inbox(
    account: EmailAccount,
    limit: number,
    search: string,
  ): Promise<{ messages: EmailHeader[]; unread: number; more: boolean }> {
    return this.use(account, async (client) => {
      await client.noop() // o servidor conta as novidades desde a última vez
      const query = {
        uid: true,
        flags: true,
        envelope: true,
        internalDate: true,
        bodyStructure: true,
        headers: SYSTEM_HEADERS,
      }
      const total = client.mailbox ? client.mailbox.exists : 0
      const unseen = total ? await client.search({ seen: false }, { uid: true }) : []
      const unread = Array.isArray(unseen) ? unseen.length : 0
      let found: FetchMessageObject[] = []
      let more = false
      if (search) {
        const hits = total
          ? await client.search(
              { or: [{ from: search }, { subject: search }, { body: search }] },
              { uid: true },
            )
          : []
        const uids = (Array.isArray(hits) ? hits : []).sort((a, b) => a - b)
        more = uids.length > limit
        const last = uids.slice(-limit)
        if (last.length) found = await client.fetchAll(last, query, { uid: true })
      } else if (total) {
        const first = Math.max(1, total - limit + 1)
        more = first > 1
        found = await client.fetchAll(`${first}:*`, query)
      }
      // O trecho é um extra: se o servidor não souber mandar um pedaço, a lista aparece sem ele.
      if (client.usable) await this.loadSnippets(client, account.id, found).catch(() => undefined)
      return { messages: found.map((m) => this.header(account.id, m)), unread, more }
    })
  }

  /** As mais novas de cada conta, juntas. Uma conta com problema não esconde as outras. */
  async list(options: { limit?: unknown; search?: unknown }): Promise<EmailList> {
    const limit = Math.min(MAX_LIST, Math.max(1, Math.floor(Number(options.limit) || EMAIL_PAGE)))
    const search =
      typeof options.search === 'string'
        ? options.search
            .replace(/\p{Cc}/gu, ' ')
            .trim()
            .slice(0, 200)
        : ''
    const chosen = await this.accounts.list()
    const result: EmailList = { messages: [], errors: [], unread: {}, more: [] }
    await Promise.all(
      chosen.map(async (account) => {
        try {
          const r = await this.inbox(account, limit, search)
          result.messages.push(...r.messages)
          result.unread[account.id] = r.unread
          if (r.more) result.more.push(account.id)
        } catch (error) {
          result.errors.push({
            accountId: account.id,
            message: error instanceof Error ? error.message : 'Não deu para ler esta conta.',
          })
        }
      }),
    )
    result.messages.sort((a, b) => b.date.localeCompare(a.date))
    return result
  }

  async history(accountId: unknown, address: unknown): Promise<EmailPast[]> {
    if (typeof address !== 'string' || !isEmailAddress(address)) return []
    const account = await this.accounts.get(accountId)
    return this.use(account, async (client) => {
      const hits = await client.search({ from: address }, { uid: true })
      const uids = (Array.isArray(hits) ? hits : []).sort((a, b) => a - b).slice(-MAX_PAST * 2)
      if (!uids.length) return []
      const found = await client.fetchAll(
        uids,
        { uid: true, envelope: true, internalDate: true },
        { uid: true },
      )
      return (
        found
          .map((m) => this.header(account.id, m))
          // O servidor procura por pedaço do endereço; aqui só vale o endereço inteiro.
          .filter((m) => m.from.address.toLowerCase() === address.toLowerCase())
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, MAX_PAST)
          .map(({ uid, subject, date }) => ({ uid, subject, date }))
      )
    })
  }

  private async load(
    accountId: unknown,
    uid: unknown,
  ): Promise<{ account: EmailAccount; email: Email; uid: number }> {
    const account = await this.accounts.get(accountId)
    if (!Number.isSafeInteger(uid) || (uid as number) < 1) throw new Error('Mensagem inválida.')
    const id = uid as number
    const key = `${account.id}:${id}`
    if (this.opened?.key === key) return { account, email: this.opened.email, uid: id }
    const source = await this.use(account, async (client) => {
      const info = await client.fetchOne(String(id), { uid: true, size: true }, { uid: true })
      if (!info) return null
      if ((info.size ?? 0) > MAX_MESSAGE) return 'grande' as const
      const full = await client.fetchOne(String(id), { uid: true, source: true }, { uid: true })
      return full ? (full.source ?? null) : null
    })
    if (source === 'grande') throw new Error('Mensagem grande demais para abrir aqui (mais de 40 MB).')
    if (!source) throw new Error('Esta mensagem não está mais na caixa de entrada.')
    const email = await PostalMime.parse(source, { attachmentEncoding: 'arraybuffer', maxNestingDepth: 50 })
    this.opened = { key, email }
    return { account, email, uid: id }
  }

  async read(accountId: unknown, uid: unknown): Promise<EmailMessage> {
    const { account, email, uid: id } = await this.load(accountId, uid)
    const used = new Set<number>()
    // Imagens que vieram dentro da própria mensagem (cid:) entram como data:. SVG não: pode ter script.
    const html =
      email.html?.replace(/cid:([^"'\s)>]+)/gi, (whole, raw: string) => {
        let cid = raw
        try {
          cid = decodeURIComponent(raw)
        } catch {
          // fica como veio
        }
        const index = email.attachments.findIndex((a) => a.contentId?.replace(/^<|>$/g, '') === cid)
        const image = email.attachments[index]
        if (!image || !/^image\/(png|jpe?g|gif|webp|bmp)$/i.test(image.mimeType)) return whole
        const data = Buffer.from(image.content as ArrayBuffer)
        if (data.length > MAX_INLINE_IMAGE) return whole
        used.add(index)
        return `data:${image.mimeType.toLowerCase()};base64,${data.toString('base64')}`
      }) ?? null
    return {
      accountId: account.id,
      uid: id,
      subject: (email.subject ?? '').trim(),
      from: person(email.from),
      to: people(email.to),
      cc: people(email.cc),
      date: email.date ?? '',
      html,
      text: email.text ?? '',
      attachments: email.attachments
        .map((a, index) => ({
          index,
          name: safeFileName(a.filename ?? `anexo-${index + 1}`),
          type: a.mimeType,
          size: (a.content as ArrayBuffer).byteLength,
        }))
        .filter((a) => !used.has(a.index)),
    }
  }

  async attachment(
    accountId: unknown,
    uid: unknown,
    index: unknown,
  ): Promise<{ name: string; data: Buffer }> {
    const { email } = await this.load(accountId, uid)
    const found = email.attachments[index as number]
    if (!Number.isInteger(index) || !found) throw new Error('Anexo não encontrado.')
    return {
      name: safeFileName(found.filename ?? `anexo-${(index as number) + 1}`),
      data: Buffer.from(found.content as ArrayBuffer),
    }
  }

  forget(accountId: string): void {
    this.drop(accountId)
    if (this.opened?.key.startsWith(`${accountId}:`)) this.opened = null
    for (const key of this.snippets.keys()) if (key.startsWith(`${accountId}:`)) this.snippets.delete(key)
  }

  close(): void {
    for (const id of [...this.clients.keys()]) this.drop(id)
    this.opened = null
    this.snippets.clear()
  }
}
