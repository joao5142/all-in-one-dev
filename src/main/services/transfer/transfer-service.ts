import crypto from 'node:crypto'
import { promises as fs, type Stats } from 'node:fs'
import path from 'node:path'
import {
  TRANSFER_MAX_FILES,
  TRANSFER_PAGE,
  TRANSFER_TTL_MS,
  encodeTransferLink,
  safeFileName,
  type FirewallInfo,
  type TransferFile,
  type TransferItem,
  type TransferOffer,
  type TransferState,
} from '../../../shared/transfer'
import { DirectServer, credentials, lanAddresses, type DirectChannel } from './webrtc-direct'

/** Pedaço de cada envio: cabe em qualquer navegador (o limite comum é 64 KB; 16 KB rende mais). */
const CHUNK = 16 * 1024
/** Mensagens na fila ao mesmo tempo: mantém o cabo cheio sem encher a memória. */
const WINDOW = 64
const AUTH_TIMEOUT_MS = 10_000
/** Dados recebidos e ainda não gravados. Passou disto, o disco não acompanha. */
const MAX_UNWRITTEN = 256 * 1024 * 1024
const MAX_HISTORY = 50

interface Incoming {
  item: TransferItem
  handle: fs.FileHandle
  temp: string
  name: string
  unwritten: number
  chain: Promise<void>
}

interface Session {
  channel: DirectChannel
  ready: boolean
  device: string
  queue: string[]
  sending: boolean
  offer: (TransferOffer & { accepted: boolean; saved: Set<number> }) | null
  incoming: Incoming | null
  closed: boolean
}

interface Options {
  folder: () => string
  onChange: (state: TransferState) => void
  addresses?: () => string[]
  accepts?: (address: string) => boolean
  firewall?: { read: () => Promise<FirewallInfo>; allow: () => Promise<void> }
}

const newId = (): string => crypto.randomBytes(8).toString('hex')
const text = (v: unknown, max: number): string =>
  // eslint-disable-next-line no-control-regex
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, max) : ''

/**
 * Uma sessão de transferência: o link aberto, os arquivos oferecidos e o que está passando.
 * O outro lado só vê os arquivos escolhidos aqui (por um número sorteado, nunca pelo caminho)
 * e só grava depois do "Receber", sempre dentro da pasta de recebidos.
 */
export class TransferService {
  private server: DirectServer | null = null
  private url: string | null = null
  private expiresAt: number | null = null
  private expiry: NodeJS.Timeout | null = null
  private session: Session | null = null
  private files: Array<TransferFile & { path: string }> = []
  private items: TransferItem[] = []
  private notify: NodeJS.Timeout | null = null
  private firewall: FirewallInfo = { state: 'unknown', other: '' }
  private reached = false

  constructor(private readonly options: Options) {}

  state(): TransferState {
    const offer = this.session?.offer
    return {
      active: this.server !== null,
      firewall: this.firewall.state,
      firewallOther: this.firewall.other,
      reached: this.reached,
      url: this.url,
      expiresAt: this.session?.ready ? null : this.expiresAt,
      device: this.session?.ready ? this.session.device : null,
      files: this.files.map(({ id, name, size }) => ({ id, name, size })),
      offer:
        offer && !offer.accepted
          ? { id: offer.id, device: offer.device, files: offer.files, total: offer.total }
          : null,
      items: this.items.map((i) => ({ ...i })),
      folder: this.options.folder(),
    }
  }

  /** Junta avisos próximos: o progresso muda milhares de vezes por segundo. */
  private changed(now = false): void {
    if (now) {
      if (this.notify) clearTimeout(this.notify)
      this.notify = null
      this.options.onChange(this.state())
    } else this.notify ??= setTimeout(() => this.changed(true), 120)
  }

  async addPaths(paths: string[]): Promise<{ added: number; skipped: string[] }> {
    const skipped: string[] = []
    let added = 0
    for (const raw of paths) {
      const file = path.resolve(raw)
      const stat: Stats | null = await fs.stat(file).catch(() => null)
      const name = path.basename(file)
      if (!stat?.isFile()) skipped.push(`${name}: não é um arquivo (compacte a pasta em .zip)`)
      else if (this.files.length >= TRANSFER_MAX_FILES)
        skipped.push(`${name}: limite de ${TRANSFER_MAX_FILES}`)
      else if (!this.files.some((f) => f.path === file)) {
        this.files.push({ id: newId(), name, size: stat.size, path: file })
        added++
      }
    }
    if (added) await this.sendList()
    this.changed(true)
    return { added, skipped }
  }

  async removeFile(id: string): Promise<void> {
    this.files = id === '*' ? [] : this.files.filter((f) => f.id !== id)
    await this.sendList()
    this.changed(true)
  }

  clearHistory(): void {
    this.items = this.items.filter((i) => i.state === 'active')
    this.changed(true)
  }

  async start(): Promise<void> {
    if (this.server) return
    const addresses = (this.options.addresses ?? lanAddresses)()
    if (addresses.length === 0)
      throw new Error(
        'Este computador não está em uma rede local. Conecte no Wi-Fi ou no cabo e tente de novo.',
      )
    const server = await DirectServer.open({
      addresses,
      accepts: this.options.accepts,
      onChannel: (channel) => this.attach(channel),
      onReach: () => {
        this.reached = true
        this.changed(true)
      },
    })
    if (this.server) return server.close() // dois cliques seguidos
    this.server = server
    this.url = `${TRANSFER_PAGE}#${encodeTransferLink(server.link)}`
    this.reached = false
    this.armExpiry()
    this.changed(true)
    void this.checkFirewall()
  }

  async checkFirewall(): Promise<void> {
    if (!this.server || !this.options.firewall) return
    this.firewall = await this.options.firewall.read()
    this.changed(true)
  }

  /** Pede a permissão ao Windows, que pergunta ao usuário, e confere se valeu. */
  async allowFirewall(): Promise<void> {
    if (!this.options.firewall) return
    await this.options.firewall.allow()
    await this.checkFirewall()
    if (this.firewall.state === 'blocked')
      throw new Error('O firewall continua barrando. Veja se a empresa ou um antivírus controla as regras.')
  }

  stop(): void {
    if (this.expiry) clearTimeout(this.expiry)
    this.expiry = null
    this.expiresAt = null
    this.url = null
    const session = this.session
    const server = this.server
    this.server = null
    if (session) this.detach(session)
    server?.close()
    this.changed(true)
  }

  private armExpiry(): void {
    if (this.expiry) clearTimeout(this.expiry)
    this.expiresAt = Date.now() + TRANSFER_TTL_MS
    this.expiry = setTimeout(() => {
      if (!this.session?.ready) this.stop()
    }, TRANSFER_TTL_MS)
    this.expiry.unref()
  }

  // ── Conexão ───────────────────────────────────────────────────────────────

  private attach(channel: DirectChannel): void {
    const server = this.server
    if (!server) return channel.close()
    const session: Session = {
      channel,
      ready: false,
      device: '',
      queue: [],
      sending: false,
      offer: null,
      incoming: null,
      closed: false,
    }
    const { token } = credentials(server.link.secret)
    const timer = setTimeout(() => channel.close(), AUTH_TIMEOUT_MS)
    channel.onClose = () => {
      clearTimeout(timer)
      this.detach(session)
    }
    channel.onText = (raw) => {
      let message: Record<string, unknown>
      try {
        message = JSON.parse(raw) as Record<string, unknown>
      } catch {
        return channel.close()
      }
      if (!message || typeof message !== 'object') return channel.close()
      if (!session.ready) {
        const given = Buffer.from(text(message.auth, 200))
        const wanted = Buffer.from(token)
        if (message.t !== 'hello' || given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted))
          return channel.close()
        clearTimeout(timer)
        // Um aparelho por vez: recarregar a página no celular troca a conexão antiga pela nova.
        if (this.session) this.detach(this.session)
        session.ready = true
        session.device = text(message.device, 40) || 'Aparelho'
        this.session = session
        void this.sendList()
        return this.changed(true)
      }
      void this.handle(session, message).catch(() => channel.close())
    }
    channel.onBinary = (data) => {
      if (session.ready) this.receiveChunk(session, data)
      else channel.close()
    }
  }

  private detach(session: Session): void {
    if (session.closed) return
    if (session.ready) void this.say(session, { t: 'bye' })
    session.closed = true
    if (session.incoming) void this.failIncoming(session, 'A conexão caiu.')
    if (this.session === session) {
      this.session = null
      if (this.server) this.armExpiry()
    }
    // A despedida acabou de entrar na fila: fecha no próximo passo, depois que ela sair.
    setTimeout(() => session.channel.close(), 0)
    this.changed(true)
  }

  private async say(session: Session, message: Record<string, unknown>): Promise<void> {
    if (!session.closed) await session.channel.sendText(JSON.stringify(message)).catch(() => undefined)
  }

  private async sendList(): Promise<void> {
    const session = this.session
    if (!session?.ready) return
    // 200 nomes compridos não cabem numa mensagem só.
    const list = this.files.map(({ id, name, size }) => ({ id, name, size }))
    for (let i = 0; i === 0 || i < list.length; i += 40)
      await this.say(session, { t: 'files', first: i === 0, items: list.slice(i, i + 40) })
  }

  private async handle(session: Session, m: Record<string, unknown>): Promise<void> {
    switch (m.t) {
      case 'get':
        if (this.files.some((f) => f.id === m.id) && !session.queue.includes(m.id as string)) {
          session.queue.push(m.id as string)
          void this.pump(session)
        }
        return
      case 'offer': {
        if (session.offer || !Array.isArray(m.files) || m.files.length === 0) return
        const files = m.files.slice(0, TRANSFER_MAX_FILES).map((f: { name?: unknown; size?: unknown }) => ({
          name: safeFileName(f?.name),
          size: Number.isSafeInteger(f?.size) && (f.size as number) >= 0 ? (f.size as number) : 0,
        }))
        session.offer = {
          id: newId(),
          device: session.device,
          files,
          total: files.reduce((sum, f) => sum + f.size, 0),
          accepted: false,
          saved: new Set(),
        }
        return this.changed(true)
      }
      case 'put': {
        const index = m.i as number
        const file = session.offer?.accepted ? session.offer.files[index] : undefined
        if (!file || session.incoming || session.offer!.saved.has(index)) return session.channel.close()
        session.offer!.saved.add(index)
        return this.openIncoming(session, file)
      }
      case 'putend':
        return this.finishIncoming(session)
      case 'offerend':
        session.offer = null
        return this.changed(true)
      default:
    }
  }

  // ── Enviar ────────────────────────────────────────────────────────────────

  private async pump(session: Session): Promise<void> {
    if (session.sending) return
    session.sending = true
    try {
      for (let id = session.queue[0]; id && !session.closed; id = session.queue[0]) {
        await this.sendFile(session, id)
        session.queue.shift()
      }
    } finally {
      session.sending = false
    }
  }

  private async sendFile(session: Session, id: string): Promise<void> {
    const file = this.files.find((f) => f.id === id)
    if (!file) return this.say(session, { t: 'fail', id, message: 'O arquivo saiu da lista.' })
    const item = this.track('out', file.name, file.size)
    let handle: fs.FileHandle | null = null
    try {
      handle = await fs.open(file.path, 'r')
      const size = (await handle.stat()).size
      item.size = size
      await this.say(session, { t: 'start', id, size })
      const inFlight = new Set<Promise<void>>()
      for (let at = 0; at < size;) {
        const buffer = Buffer.allocUnsafe(Math.min(CHUNK, size - at))
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, at)
        if (bytesRead === 0) throw new Error('O arquivo mudou durante o envio.')
        at += bytesRead
        if (session.closed) throw new Error('A conexão caiu.')
        const sent = session.channel.sendBinary(buffer.subarray(0, bytesRead)).then(() => {
          inFlight.delete(sent)
          item.done += bytesRead
          this.changed()
        })
        sent.catch(() => undefined)
        inFlight.add(sent)
        if (inFlight.size >= WINDOW) await Promise.race(inFlight)
      }
      await Promise.all(inFlight)
      await this.say(session, { t: 'end', id })
      this.finish(item)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Não deu para ler o arquivo.'
      this.finish(item, /ENOENT|EACCES|EPERM|EBUSY/.test(message) ? 'Não deu para ler o arquivo.' : message)
      await this.say(session, { t: 'fail', id, message: 'Não deu para enviar este arquivo.' })
    } finally {
      await handle?.close()
    }
  }

  // ── Receber ───────────────────────────────────────────────────────────────

  async answer(offerId: string, accept: boolean): Promise<void> {
    const session = this.session
    const offer = session?.offer
    if (!session || !offer || offer.id !== offerId) throw new Error('Este pedido não vale mais.')
    if (accept) {
      await fs.mkdir(this.options.folder(), { recursive: true })
      offer.accepted = true
    } else session.offer = null
    this.changed(true)
    await this.say(session, { t: accept ? 'accept' : 'refuse' })
  }

  /** Nome livre na pasta: "foto.jpg", "foto (2).jpg"… Cria o arquivo já reservado. */
  private async reserve(name: string): Promise<string> {
    const { name: stem, ext } = path.parse(name)
    for (let i = 1; i < 1000; i++) {
      const target = path.join(this.options.folder(), i === 1 ? name : `${stem} (${i})${ext}`)
      try {
        await (await fs.open(target, 'wx')).close()
        return target
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    }
    throw new Error('Há arquivos demais com este nome.')
  }

  private async openIncoming(session: Session, file: { name: string; size: number }): Promise<void> {
    const temp = path.join(this.options.folder(), `.recebendo-${newId()}`)
    const item = this.track('in', file.name, file.size)
    // Os pedaços chegam antes de o arquivo abrir: a fila segura a ordem.
    let ready!: (handle: fs.FileHandle) => void
    let fail!: (error: unknown) => void
    const opened = new Promise<fs.FileHandle>((resolve, reject) => ((ready = resolve), (fail = reject)))
    const incoming: Incoming = {
      item,
      handle: null as unknown as fs.FileHandle,
      temp,
      name: file.name,
      unwritten: 0,
      chain: opened.then((handle) => void (incoming.handle = handle)),
    }
    incoming.chain.catch(() => undefined)
    session.incoming = incoming
    this.changed(true)
    await fs.open(temp, 'wx').then(ready, fail)
    await incoming.chain.catch(() => this.failIncoming(session, 'Não deu para gravar na pasta.'))
  }

  private receiveChunk(session: Session, data: Buffer): void {
    const incoming = session.incoming
    if (!incoming) return
    incoming.item.done += data.length
    incoming.unwritten += data.length
    // Mais do que foi anunciado e aprovado, ou mais rápido que o disco: para.
    if (incoming.item.done > incoming.item.size || incoming.unwritten > MAX_UNWRITTEN) {
      void this.failIncoming(session, 'O arquivo não bateu com o que foi anunciado.')
      return session.channel.close()
    }
    incoming.chain = incoming.chain.then(async () => {
      await incoming.handle.write(data)
      incoming.unwritten -= data.length
    })
    incoming.chain.catch(() => {
      if (session.incoming === incoming) {
        void this.failIncoming(session, 'Não deu para gravar (disco cheio?).')
        session.channel.close()
      }
    })
    this.changed()
  }

  private async finishIncoming(session: Session): Promise<void> {
    const incoming = session.incoming
    if (!incoming) return
    session.incoming = null
    try {
      await incoming.chain
      await incoming.handle.close()
      if (incoming.item.done !== incoming.item.size) throw new Error('Chegou incompleto.')
      const target = await this.reserve(incoming.name)
      await fs.rename(incoming.temp, target)
      incoming.item.name = path.basename(target)
      // Marca de "veio de outro lugar": o Windows avisa antes de abrir um programa recebido.
      if (process.platform === 'win32')
        await fs
          .writeFile(`${target}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
          .catch(() => undefined)
      this.finish(incoming.item)
      await this.say(session, { t: 'saved' })
    } catch (error) {
      await fs.rm(incoming.temp, { force: true }).catch(() => undefined)
      this.finish(incoming.item, error instanceof Error ? error.message : 'Não deu para gravar.')
      await this.say(session, { t: 'notsaved' })
    }
  }

  private async failIncoming(session: Session, message: string): Promise<void> {
    const incoming = session.incoming
    if (!incoming) return
    session.incoming = null
    this.finish(incoming.item, message)
    await incoming.chain.catch(() => undefined)
    await incoming.handle?.close().catch(() => undefined)
    await fs.rm(incoming.temp, { force: true }).catch(() => undefined)
  }

  // ── Histórico (só enquanto o app está aberto) ─────────────────────────────

  private track(direction: 'out' | 'in', name: string, size: number): TransferItem {
    const item: TransferItem = { id: newId(), direction, name, size, done: 0, state: 'active' }
    this.items = [item, ...this.items].slice(0, MAX_HISTORY)
    this.changed(true)
    return item
  }

  private finish(item: TransferItem, error?: string): void {
    item.state = error ? 'failed' : 'done'
    item.at = Date.now()
    if (error) item.error = error
    this.changed(true)
  }
}
