import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import tls from 'node:tls'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { KvStore } from '../kv-store'
import { isAutomatic, snippetOf } from '../../../shared/email'
import { EmailAccounts } from './email-accounts'
import { EmailService } from './email-service'

const B64 = Buffer.from('conteudo do pdf').toString('base64')
const PNG = Buffer.from('89504e470d0a1a0a', 'hex').toString('base64')
const RAW = [
  'From: Marina Lopes <marina@cliente.com>',
  'To: contato@joao.dev',
  'Subject: =?utf-8?B?' + Buffer.from('Aprovação da proposta').toString('base64') + '?=',
  'Date: Tue, 22 Dec 2026 10:21:00 -0300',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary=B',
  '',
  '--B',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<p>Oi João</p><img src="cid:logo@x"><img src="https://rastreio.com/p.gif">',
  '--B',
  'Content-Type: image/png',
  'Content-ID: <logo@x>',
  'Content-Disposition: inline; filename=logo.png',
  'Content-Transfer-Encoding: base64',
  '',
  PNG,
  '--B',
  'Content-Type: application/pdf',
  'Content-Disposition: attachment; filename="../../contrato.pdf"',
  'Content-Transfer-Encoding: base64',
  '',
  B64,
  '--B--',
  '',
].join('\r\n')

/** Servidor IMAP mínimo, com TLS: o bastante para o cliente de verdade conversar com ele. */
async function fakeImap(dir: string) {
  const key = path.join(dir, 'k.pem')
  const cert = path.join(dir, 'c.pem')
  execFileSync('openssl', [
    'req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes',
    '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
  ], { stdio: 'pipe' }) // prettier-ignore
  const commands: string[] = []
  const server = tls.createServer({ key: await readFile(key), cert: await readFile(cert) }, (socket) => {
    socket.on('error', () => undefined)
    socket.write('* OK [CAPABILITY IMAP4rev1] pronto\r\n')
    let buffer = ''
    socket.on('data', (d) => {
      buffer += d.toString('latin1')
      for (let end = buffer.indexOf('\r\n'); end >= 0; end = buffer.indexOf('\r\n')) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const [tag, ...rest] = line.split(' ')
        const command = rest.join(' ')
        commands.push(command)
        const done = (text = 'OK feito') => socket.write(`${tag} ${text}\r\n`)
        const upper = command.toUpperCase()
        if (upper.startsWith('LOGIN'))
          done(command.includes('certa') ? 'OK' : 'NO [AUTHENTICATIONFAILED] nao')
        else if (upper.startsWith('CAPABILITY')) {
          socket.write('* CAPABILITY IMAP4rev1\r\n')
          done()
        } else if (upper.startsWith('LIST') || upper.startsWith('LSUB')) {
          socket.write('* LIST () "/" INBOX\r\n')
          done()
        } else if (upper.startsWith('EXAMINE') || upper.startsWith('SELECT')) {
          socket.write(
            '* FLAGS (\\Seen)\r\n* 1 EXISTS\r\n* 0 RECENT\r\n* OK [UIDVALIDITY 1] ok\r\n* OK [UIDNEXT 8] ok\r\n',
          )
          done('OK [READ-ONLY] feito')
        } else if (upper.startsWith('UID SEARCH')) {
          socket.write('* SEARCH 7\r\n')
          done()
        } else if (/BODY\.PEEK\[1\]</.test(upper)) {
          const start =
            '<style>p{color:red}</style><p>Oi Jo&atilde;o, &#231;&amp;lt; <b>tudo certo</b>&nbsp;por aqui?</p><img src="https'
          socket.write(`* 1 FETCH (UID 7 BODY[1]<0> {${start.length}}\r\n${start})\r\n`)
          done()
        } else if (/FETCH/.test(upper)) {
          const headers = 'Precedence: bulk\r\n\r\n'
          const system = /HEADER\.FIELDS/.test(upper)
            ? ` BODY[HEADER.FIELDS (LIST-UNSUBSCRIBE LIST-ID AUTO-SUBMITTED PRECEDENCE)] {${headers.length}}\r\n${headers}`
            : ''
          const source = /BODY(\.PEEK)?\[\]/.test(upper)
            ? ` BODY[] {${Buffer.byteLength(RAW)}}\r\n${RAW}`
            : ` RFC822.SIZE ${Buffer.byteLength(RAW)} INTERNALDATE "22-Dec-2026 10:21:00 -0300" ENVELOPE ("Tue, 22 Dec 2026 10:21:00 -0300" "Assunto" (("Marina Lopes" NIL "marina" "cliente.com")) NIL NIL NIL NIL NIL NIL "<1@x>") BODYSTRUCTURE (("TEXT" "HTML" NIL NIL NIL "7BIT" 10 1 NIL NIL NIL)("APPLICATION" "PDF" NIL NIL NIL "BASE64" 20 NIL ("ATTACHMENT" ("FILENAME" "contrato.pdf")) NIL) "MIXED" ("BOUNDARY" "B") NIL NIL)`
          socket.write(`* 1 FETCH (UID 7 FLAGS ()${system}${source})\r\n`)
          done()
        } else if (upper.startsWith('LOGOUT')) {
          socket.write('* BYE tchau\r\n')
          done()
        } else done()
      }
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  return {
    port: (server.address() as { port: number }).port,
    ca: await readFile(cert, 'utf8'),
    commands,
    close: () => server.close(),
  }
}

describe('e-mail por IMAP', () => {
  let dir: string
  let imap: Awaited<ReturnType<typeof fakeImap>>
  let accounts: EmailAccounts
  let service: EmailService
  const cipher = {
    available: () => true,
    encrypt: (t: string) => Buffer.from(t).toString('hex'),
    decrypt: (d: string) => Buffer.from(d, 'hex').toString(),
  }
  const input = () => ({
    provider: 'imap' as const,
    email: 'contato@joao.dev',
    host: 'localhost',
    port: imap.port,
    password: 'certa',
  })
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'aio-email-'))
    imap = await fakeImap(dir)
    accounts = new EmailAccounts(new KvStore(() => dir), cipher)
    service = new EmailService(accounts, imap.ca)
  })
  afterEach(async () => {
    service.close()
    imap.close()
    await rm(dir, { recursive: true, force: true })
  })

  it('testa, lista e abre sem marcar nada no servidor', async () => {
    expect(await service.test(input())).toBe(1)
    const { account } = await accounts.save(input())
    expect(JSON.stringify(await accounts.list())).not.toContain('certa')

    const list = await service.list({})
    expect(list.errors).toEqual([])
    expect(list.unread).toEqual({ [account.id]: 1 })
    expect(list.messages[0]).toMatchObject({
      uid: 7,
      from: { name: 'Marina Lopes', address: 'marina@cliente.com' },
      seen: false,
      attachments: true,
      automatic: true,
      snippet: 'Oi João, ç&lt; tudo certo por aqui?',
    })
    // O trecho não é baixado de novo na próxima atualização.
    const pieces = () => imap.commands.filter((c) => /PEEK\[1\]</i.test(c)).length
    expect(pieces()).toBe(1)
    await service.list({})
    expect(pieces()).toBe(1)

    expect(await service.history(account.id, 'marina@cliente.com')).toHaveLength(1)
    expect(await service.history(account.id, 'arina@cliente.com')).toEqual([])
    expect(await service.history(account.id, 'x"\r\nA1 DELETE INBOX')).toEqual([])

    const m = await service.read(account.id, 7)
    expect(m.subject).toBe('Aprovação da proposta')
    expect(m.html).toContain(`src="data:image/png;base64,${PNG}"`)
    expect(m.attachments).toEqual([{ index: 1, name: 'contrato.pdf', type: 'application/pdf', size: 15 }])
    expect((await service.attachment(account.id, 7, 1)).data.toString()).toBe('conteudo do pdf')

    const sent = imap.commands.join('\n').toUpperCase()
    expect(sent).toContain('EXAMINE')
    expect(sent).not.toMatch(/\b(SELECT|STORE|COPY|MOVE|EXPUNGE|APPEND|DELETE)\b/)
    expect(sent).not.toMatch(/BODY\[/)
  })

  it('a busca não deixa o texto virar comando', async () => {
    await accounts.save(input())
    await service.list({ search: 'x"\r\nA1 DELETE INBOX\r\n' })
    expect(imap.commands.some((c) => /^DELETE/i.test(c))).toBe(false)
  })

  it('senha errada e certificado desconhecido têm mensagem clara', async () => {
    await expect(service.test({ ...input(), password: 'x' })).rejects.toThrow(/recusou o usuário ou a senha/)
    await expect(new EmailService(accounts).test(input())).rejects.toThrow(/não confia no certificado/)
    // Certificado confiável, mas de outro endereço: continua recusado, e diz de quem ele é.
    await expect(service.test({ ...input(), host: '127.0.0.1' })).rejects.toThrow(/Ele é de localhost/)
    expect(imap.commands.filter((c) => /certa/.test(c))).toEqual([])
  })

  it('aceita a autoridade que o sistema aceita (antivírus que inspeciona o e-mail)', async () => {
    const real = tls.getCACertificates
    const spy = vi
      .spyOn(tls, 'getCACertificates')
      .mockImplementation((type) => (type === 'system' ? [imap.ca] : real(type)))
    try {
      const plain = new EmailService(accounts)
      expect(await plain.test(input())).toBe(1)
      await expect(plain.test({ ...input(), host: '127.0.0.1' })).rejects.toThrow(/não é deste endereço/)
      plain.close()
    } finally {
      spy.mockRestore()
    }
  })

  it('a senha guardada não segue para outro servidor', async () => {
    const { account } = await accounts.save(input())
    const moved = { ...input(), id: account.id, host: '127.0.0.1', password: undefined }
    await expect(accounts.save(moved)).rejects.toThrow('Informe a senha.')
    await expect(service.test(moved)).rejects.toThrow('Informe a senha.')
    await expect(accounts.password({ ...account, host: 'mau.com' })).rejects.toThrow(
      /servidor da conta mudou/,
    )
  })

  it('uma conta com problema não esconde as outras; Microsoft é recusada', async () => {
    await accounts.save(input())
    await accounts.save({ ...input(), email: 'b@joao.dev', password: 'errada-mesmo' })
    const kv = await service.list({})
    expect(kv.messages.length + kv.errors.length).toBe(2)
    await expect(
      accounts.save({ ...input(), email: 'c@x.com', host: 'outlook.office365.com', port: 993 }),
    ).rejects.toThrow(/Microsoft/)
  })
})

describe('pessoa ou aviso', () => {
  it('reconhece sistemas pelo endereço e pelos cabeçalhos', () => {
    for (const a of ['noreply@x.com', 'no-reply+1@x.com', 'nao-responda@x.com', 'notifications@github.com'])
      expect(isAutomatic(a, '')).toBe(true)
    for (const a of [
      'marina@cliente.com',
      'noronha@x.com',
      'alberto@x.com',
      'avisoes@x.com',
      'suporte@x.com',
    ])
      expect(isAutomatic(a, 'X-Outro: List-Id: y\r\n')).toBe(false)
    expect(isAutomatic('ana@loja.com', 'List-Unsubscribe: <https://x>\r\n')).toBe(true)
    expect(isAutomatic('ana@loja.com', 'Auto-Submitted: auto-generated\r\n')).toBe(true)
    expect(isAutomatic('ana@loja.com', 'Auto-Submitted: no\r\n')).toBe(false)
  })

  it('o trecho tira links, citações e caracteres invisíveis', () => {
    expect(snippetOf('Oi\u200b,\r\n\r\n  veja https://x.com/a?b=1 aqui\n> texto antigo\n')).toBe(
      'Oi , veja aqui',
    )
  })
})
