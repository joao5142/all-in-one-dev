import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import crypto from 'node:crypto'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  encodeTransferLink,
  isLanAddress,
  safeFileName,
  type FirewallState,
  type TransferState,
} from '../../../shared/transfer'
import { bindingResponse, isValidRequest } from './stun'
import { TransferService } from './transfer-service'
import { credentials, lanAddresses, type DirectChannel } from './webrtc-direct'

describe('link e endereços', () => {
  it('só redes locais; placas virtuais por último', () => {
    for (const ip of ['192.168.0.12', '10.1.2.3', '172.16.0.1', '172.31.9.9', '169.254.3.4'])
      expect(isLanAddress(ip), ip).toBe(true)
    for (const ip of ['8.8.8.8', '172.32.0.1', '127.0.0.1', '192.168.0.999', 'x', '100.64.0.1'])
      expect(isLanAddress(ip), ip).toBe(false)
    const v4 = (address: string, internal = false) => ({ family: 'IPv4', address, internal }) as never
    expect(
      lanAddresses({
        'vEthernet (WSL)': [v4('172.20.0.1')],
        Loopback: [v4('127.0.0.1', true)],
        'Wi-Fi': [v4('192.168.0.12')],
        Publica: [v4('200.1.1.1')],
      }),
    ).toEqual(['192.168.0.12', '172.20.0.1'])
  })

  it('formato que a página do celular lê', () => {
    const link = encodeTransferLink({
      addresses: ['192.168.0.12', '10.0.0.5'],
      port: 51000,
      fingerprint: 'a'.repeat(64),
      secret: 'b'.repeat(32),
    })
    expect(link).toMatch(/^1~([\d.+]{7,70})~(\d{1,5})~([0-9a-f]{64})~([0-9a-f]{32})$/)
  })

  it('nomes recebidos nunca carregam caminho nem truques', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd')
    expect(safeFileName('C:\\Windows\\system32\\a.dll')).toBe('a.dll')
    expect(safeFileName('foto\u202egpj.exe')).toBe('fotogpj.exe')
    expect(safeFileName('nota.txt:oculto')).toBe('nota.txtoculto')
    expect(safeFileName('con.txt')).toBe('_con.txt')
    expect(safeFileName('...')).toBe('arquivo')
    expect(safeFileName(undefined)).toBe('arquivo')
    expect(safeFileName(`${'a'.repeat(400)}.pdf`)).toMatch(/^a{150}\.pdf$/)
  })
})

describe('STUN', () => {
  const attr = (type: number, value: Buffer) => {
    const h = Buffer.alloc(4)
    h.writeUInt16BE(type, 0)
    h.writeUInt16BE(value.length, 2)
    return Buffer.concat([h, value, Buffer.alloc((4 - (value.length % 4)) % 4)])
  }
  const request = (user: string, password: string) => {
    const head = Buffer.concat([Buffer.from('000100002112a442', 'hex'), crypto.randomBytes(12)])
    const body = attr(6, Buffer.from(user))
    head.writeUInt16BE(body.length + 24, 2)
    const signature = crypto
      .createHmac('sha1', password)
      .update(Buffer.concat([head, body]))
      .digest()
    return Buffer.concat([head, body, attr(8, signature)])
  }

  it('só aceita quem assina com a senha do QR code', () => {
    const { ufrag, password } = credentials('segredo')
    expect(isValidRequest(request(`${ufrag}:abcd`, password), ufrag, password)).toBe(true)
    expect(isValidRequest(request(`${ufrag}:abcd`, 'errada'), ufrag, password)).toBe(false)
    expect(isValidRequest(request('outro:abcd', password), ufrag, password)).toBe(false)
    const cut = request(`${ufrag}:abcd`, password).subarray(0, 30)
    expect(isValidRequest(cut, ufrag, password)).toBe(false)
    expect(isValidRequest(Buffer.alloc(20), ufrag, password)).toBe(false)
  })

  it('a resposta repete a transação e leva o endereço de quem pediu', () => {
    const m = request('a:b', 'c')
    const r = bindingResponse(m, '192.168.0.7', 5000, 'c')
    expect(r.readUInt16BE(0)).toBe(0x0101)
    expect(r.subarray(8, 20)).toEqual(m.subarray(8, 20))
    expect(r.readUInt16BE(2)).toBe(r.length - 20)
    expect(r.readUInt16BE(26) ^ 0x2112).toBe(5000)
    expect(r[28]! ^ 0x21).toBe(192)
  })
})

describe('TransferService', () => {
  let base: string
  let service: TransferService
  let state: TransferState
  const folder = () => path.join(base, 'recebidos')
  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'aio-transf-'))
    service = new TransferService({
      folder,
      onChange: (s) => (state = s),
      addresses: () => ['192.168.0.12'],
    })
    await service.start()
  })
  afterEach(async () => {
    service.stop()
    await rm(base, { recursive: true, force: true })
  })

  /** Um navegador de mentira do outro lado do canal. */
  const connect = (auth?: string) => {
    const sent: Array<Record<string, unknown>> = []
    const binary: Buffer[] = []
    let closed = false
    const channel: DirectChannel = {
      onText: () => undefined,
      onBinary: () => undefined,
      onClose: () => undefined,
      sendText: async (t) => void sent.push(JSON.parse(t)),
      sendBinary: async (b) => void binary.push(Buffer.from(b)),
      close: () => {
        if (closed) return
        closed = true
        channel.onClose()
      },
    }
    ;(service as unknown as { attach(c: DirectChannel): void }).attach(channel)
    const secret = state.url!.split('~').pop()!
    const say = (m: unknown) => channel.onText(JSON.stringify(m))
    say({ t: 'hello', auth: auth ?? credentials(secret).token, device: 'iPhone' })
    return { sent, binary, say, channel, isClosed: () => closed }
  }
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10))
    expect(ok()).toBe(true)
  }

  it('sem o token do QR code, cai fora sem ver nada', () => {
    const c = connect('0'.repeat(64))
    expect(c.isClosed()).toBe(true)
    expect(c.sent).toEqual([])
    expect(state.device).toBeNull()
  })

  it('envia só o que está na lista, inteiro e sem revelar o caminho', async () => {
    const content = crypto.randomBytes(300_000)
    await writeFile(path.join(base, 'a.bin'), content)
    await service.addPaths([path.join(base, 'a.bin'), base])
    const c = connect()
    await until(() => c.sent.some((m) => m.t === 'files'))
    expect(JSON.stringify(c.sent)).not.toContain(base)
    c.say({ t: 'get', id: '/etc/passwd' })
    c.say({ t: 'get', id: state.files[0]!.id })
    await until(() => c.sent.some((m) => m.t === 'end'))
    expect(Buffer.concat(c.binary).equals(content)).toBe(true)
    expect(state.items[0]).toMatchObject({ direction: 'out', state: 'done', done: 300_000 })
  })

  it('só grava depois do Receber; nome repetido ganha número', async () => {
    const c = connect()
    c.say({
      t: 'offer',
      files: [
        { name: '../foto.jpg', size: 5 },
        { name: 'foto.jpg', size: 3 },
      ],
    })
    expect(state.offer).toMatchObject({ device: 'iPhone', total: 8 })
    expect(await readdir(base)).not.toContain('recebidos')
    await service.answer(state.offer!.id, true)
    c.say({ t: 'put', i: 0 })
    c.channel.onBinary(Buffer.from('ola'))
    c.channel.onBinary(Buffer.from('!!'))
    c.say({ t: 'putend', i: 0 })
    await until(() => c.sent.filter((m) => m.t === 'saved').length === 1)
    c.say({ t: 'put', i: 1 })
    c.channel.onBinary(Buffer.from('abc'))
    c.say({ t: 'putend', i: 1 })
    await until(() => c.sent.filter((m) => m.t === 'saved').length === 2)
    expect((await readdir(folder())).sort()).toEqual(['foto (2).jpg', 'foto.jpg'])
    expect(await readFile(path.join(folder(), 'foto.jpg'), 'utf8')).toBe('ola!!')
  })

  it('mandar arquivo sem aprovação, ou maior que o anunciado, derruba a conexão', async () => {
    const c = connect()
    c.say({ t: 'offer', files: [{ name: 'x', size: 2 }] })
    c.say({ t: 'put', i: 0 })
    await until(c.isClosed)

    const d = connect()
    d.say({ t: 'offer', files: [{ name: 'x', size: 2 }] })
    await service.answer(state.offer!.id, true)
    d.say({ t: 'put', i: 0 })
    d.channel.onBinary(Buffer.alloc(3))
    await until(d.isClosed)
    await until(() => state.items[0]?.state === 'failed')
    await new Promise((r) => setTimeout(r, 50))
    expect(await readdir(folder())).toEqual([])
  })

  it('encerrar o link avisa e derruba quem está conectado', async () => {
    const c = connect()
    expect(state.device).toBe('iPhone')
    service.stop()
    await until(c.isClosed)
    expect(c.sent.at(-1)).toEqual({ t: 'bye' })
    expect(state).toMatchObject({ active: false, url: null, device: null })
  })

  it('mostra o firewall barrando e some depois de liberar', async () => {
    let firewall: FirewallState = 'blocked'
    const guarded = new TransferService({
      folder,
      onChange: (s) => (state = s),
      addresses: () => ['192.168.0.12'],
      firewall: {
        read: async () => ({ state: firewall, other: '' }),
        allow: async () => void (firewall = 'ok'),
      },
    })
    await guarded.start()
    await until(() => state.firewall === 'blocked')
    expect(state.reached).toBe(false)
    await guarded.allowFirewall()
    expect(state.firewall).toBe('ok')
    guarded.stop()
  })
})
