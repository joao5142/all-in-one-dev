import crypto from 'node:crypto'
import { crc32 } from 'node:zlib'

/**
 * O mínimo do STUN (RFC 8489) para um lado "ICE-lite": conferir o pedido de conexão do
 * navegador e responder. Quem não tem a senha que está no QR code não passa daqui.
 */
const BINDING_REQUEST = 0x0001
const BINDING_RESPONSE = 0x0101
const COOKIE = Buffer.from([0x21, 0x12, 0xa4, 0x42])
const USERNAME = 0x0006
const MESSAGE_INTEGRITY = 0x0008
const XOR_MAPPED_ADDRESS = 0x0020
const FINGERPRINT = 0x8028

const hmac = (key: string, data: Buffer): Buffer => crypto.createHmac('sha1', key).update(data).digest()

function attribute(type: number, value: Buffer): Buffer {
  const head = Buffer.alloc(4)
  head.writeUInt16BE(type, 0)
  head.writeUInt16BE(value.length, 2)
  return Buffer.concat([head, value, Buffer.alloc((4 - (value.length % 4)) % 4)])
}

export const isStun = (m: Buffer): boolean => m.length >= 20 && m[0]! < 4 && m.subarray(4, 8).equals(COOKIE)

/** Pedido de conexão assinado com a senha certa? */
export function isValidRequest(m: Buffer, ufrag: string, password: string): boolean {
  if (!isStun(m) || m.readUInt16BE(0) !== BINDING_REQUEST || m.readUInt16BE(2) !== m.length - 20) return false
  let user = ''
  for (let at = 20; at + 4 <= m.length;) {
    const type = m.readUInt16BE(at)
    const length = m.readUInt16BE(at + 2)
    if (at + 4 + length > m.length) return false
    if (type === USERNAME) user = m.toString('utf8', at + 4, at + 4 + length)
    if (type === MESSAGE_INTEGRITY) {
      if (length !== 20 || !user.startsWith(`${ufrag}:`)) return false
      // A assinatura cobre o que vem antes dela, com o tamanho contado até ela.
      const signed = Buffer.from(m.subarray(0, at))
      signed.writeUInt16BE(at - 20 + 24, 2)
      return crypto.timingSafeEqual(hmac(password, signed), m.subarray(at + 4, at + 24))
    }
    at += 4 + length + ((4 - (length % 4)) % 4)
  }
  return false
}

/** Resposta assinada, com o endereço de quem pediu. */
export function bindingResponse(request: Buffer, address: string, port: number, password: string): Buffer {
  const mapped = Buffer.alloc(8)
  mapped[1] = 1 // IPv4
  mapped.writeUInt16BE(port ^ COOKIE.readUInt16BE(0), 2)
  address.split('.').forEach((n, i) => (mapped[4 + i] = Number(n) ^ COOKIE[i]!))
  const header = (length: number): Buffer => {
    const h = Buffer.alloc(20)
    h.writeUInt16BE(BINDING_RESPONSE, 0)
    h.writeUInt16BE(length, 2)
    request.copy(h, 4, 4, 20)
    return h
  }
  let body = attribute(XOR_MAPPED_ADDRESS, mapped)
  body = Buffer.concat([
    body,
    attribute(MESSAGE_INTEGRITY, hmac(password, Buffer.concat([header(body.length + 24), body]))),
  ])
  const head = header(body.length + 8)
  const check = Buffer.alloc(4)
  check.writeUInt32BE((crc32(Buffer.concat([head, body])) ^ 0x5354554e) >>> 0, 0)
  return Buffer.concat([head, body, attribute(FINGERPRINT, check)])
}
