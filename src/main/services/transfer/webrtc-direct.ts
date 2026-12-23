import crypto from 'node:crypto'
import dgram from 'node:dgram'
import os from 'node:os'
import { CipherContext, DtlsServer, HashAlgorithm, SignatureAlgorithm } from '#werift/dtls'
import { SCTP, type SctpTransport } from '#werift/sctp'
import { isLanAddress, type TransferLink } from '../../../shared/transfer'
import { bindingResponse, isStun, isValidRequest } from './stun'

/** Tipos de mensagem do canal de dados (RFC 8831). */
const PPID_TEXT = 51
const PPID_BINARY = 53
const P256 = 23
/** Um navegador tenta a conexão por alguns caminhos ao mesmo tempo. */
const MAX_PEERS = 12
/** Silêncio total por este tempo: o outro lado foi embora (o navegador renova a cada poucos segundos). */
const PEER_TIMEOUT_MS = 30_000

/** Canal aberto com o navegador do outro lado. */
export interface DirectChannel {
  onText: (text: string) => void
  onBinary: (data: Buffer) => void
  onClose: () => void
  /** Resolve quando a mensagem saiu da fila: é o que segura o ritmo do envio. */
  sendText(text: string): Promise<void>
  sendBinary(data: Buffer): Promise<void>
  close(): void
}

/** As credenciais da conexão saem do segredo do QR code; ele mesmo nunca passa pela rede. */
export function credentials(secret: string): { ufrag: string; password: string; token: string } {
  const derive = (what: string): string =>
    crypto.createHash('sha256').update(`aio-transferir:${what}:${secret}`).digest('hex')
  return {
    ufrag: derive('ufrag').slice(0, 16),
    password: derive('senha').slice(0, 48),
    token: derive('token'),
  }
}

const VIRTUAL =
  /vethernet|wsl|docker|virtualbox|vmware|hyper-v|loopback|tailscale|zerotier|^(br-|veth|utun|tun|tap)/i

/** Endereços deste PC na rede local; os de máquinas virtuais e VPN ficam por último. */
export function lanAddresses(interfaces = os.networkInterfaces()): string[] {
  const found = Object.entries(interfaces).flatMap(([name, list]) =>
    (list ?? [])
      .filter((a) => a.family === 'IPv4' && !a.internal && isLanAddress(a.address))
      .map((a) => ({ address: a.address, last: VIRTUAL.test(name) || a.address.startsWith('169.254.') })),
  )
  return found
    .sort((a, b) => Number(a.last) - Number(b.last))
    .map((a) => a.address)
    .slice(0, 4)
}

interface Peer {
  address: string
  port: number
  seen: number
  receive: (data: Buffer) => void
  close: () => void
}

/**
 * O lado "servidor" do WebRTC Direct: um navegador conecta aqui sabendo só o endereço, a
 * impressão digital do certificado e o segredo, todos no QR code. Não há servidor no meio.
 *
 *  - ICE-lite: só responde a quem assina o pedido com a senha do QR code.
 *  - DTLS: o navegador confere o certificado deste PC pela impressão digital.
 *  - O primeiro texto do canal precisa trazer o token (conferido por quem usa a classe).
 *
 * Escuta só enquanto o link está aberto, e só fala com endereços da rede local.
 */
export class DirectServer {
  private readonly peers = new Map<string, Peer>()
  private sweep: NodeJS.Timeout | null = null

  private constructor(
    private readonly socket: dgram.Socket,
    private readonly cert: { certPem: string; keyPem: string; signatureHash: unknown },
    readonly link: TransferLink,
    private readonly onChannel: (channel: DirectChannel) => void,
    private readonly accepts: (address: string) => boolean,
    private readonly onReach: () => void,
  ) {}

  static async open(options: {
    addresses: string[]
    onChannel: (channel: DirectChannel) => void
    accepts?: (address: string) => boolean
    /** Chegou um pedido assinado com o segredo do link: o caminho até aqui está livre. */
    onReach?: () => void
  }): Promise<DirectServer> {
    const cert = await CipherContext.createSelfSignedCertificateWithKey(
      { signature: SignatureAlgorithm.ecdsa_3, hash: HashAlgorithm.sha256_4 },
      P256,
    )
    const fingerprint = crypto
      .createHash('sha256')
      .update(new crypto.X509Certificate(cert.certPem).raw)
      .digest('hex')
    const socket = dgram.createSocket('udp4')
    await new Promise<void>((resolve, reject) => {
      socket.once('error', reject)
      socket.bind(0, () => {
        socket.off('error', reject)
        resolve()
      })
    })
    try {
      socket.setRecvBufferSize(4 << 20)
      socket.setSendBufferSize(4 << 20)
    } catch {
      // O sistema limita o tamanho: segue com o padrão.
    }
    const server = new DirectServer(
      socket,
      cert,
      {
        addresses: options.addresses,
        port: socket.address().port,
        fingerprint,
        secret: crypto.randomBytes(16).toString('hex'),
      },
      options.onChannel,
      options.accepts ?? isLanAddress,
      options.onReach ?? (() => undefined),
    )
    server.listen()
    return server
  }

  private listen(): void {
    const { ufrag, password } = credentials(this.link.secret)
    this.socket.on('error', () => this.close())
    this.socket.on('message', (data, from) => {
      if (!this.accepts(from.address)) return
      const key = `${from.address}:${from.port}`
      if (isStun(data)) {
        if (!isValidRequest(data, ufrag, password)) return
        let peer = this.peers.get(key)
        if (!peer) {
          if (this.peers.size >= MAX_PEERS) return
          peer = this.createPeer(key, from.address, from.port)
          this.peers.set(key, peer)
          this.onReach()
        }
        peer.seen = Date.now()
        this.send(bindingResponse(data, from.address, from.port, password), from.port, from.address)
        return
      }
      // DTLS (RFC 7983), só de quem já provou que tem o QR code.
      const peer = data[0]! > 19 && data[0]! < 64 ? this.peers.get(key) : undefined
      if (!peer) return
      peer.seen = Date.now()
      peer.receive(data)
    })
    this.sweep = setInterval(() => {
      for (const peer of [...this.peers.values()]) if (Date.now() - peer.seen > PEER_TIMEOUT_MS) peer.close()
    }, 5_000)
    this.sweep.unref()
  }

  private send(data: Buffer, port: number, address: string): void {
    try {
      this.socket.send(data, port, address)
    } catch {
      // Fechou no meio do envio.
    }
  }

  private createPeer(key: string, address: string, port: number): Peer {
    let closed = false
    let channel: DirectChannel | null = null
    let sctp: SCTP | null = null
    const transport = {
      type: 'udp',
      address: { address, port, family: 'IPv4' },
      closed: false,
      peerAuthenticated: true,
      onData: (_data: Buffer, _from: [string, number]): void => undefined,
      send: async (data: Buffer) => this.send(data, port, address),
      close: async () => {
        transport.closed = true
      },
    }
    const dtls = new DtlsServer({
      transport,
      cert: this.cert.certPem,
      key: this.cert.keyPem,
      signatureHash: this.cert.signatureHash,
      extendedMasterSecret: true,
      certificateRequest: false,
      // O caminho já foi conferido pelo ICE.
      addressValidation: 'ice-authenticated',
    })
    const close = (): void => {
      if (closed) return
      closed = true
      this.peers.delete(key)
      void sctp?.stop().catch(() => undefined)
      try {
        dtls.close()
      } catch {
        // já estava fechado
      }
      channel?.onClose()
    }
    dtls.onError.subscribe(close)
    dtls.onClose.subscribe(close)
    dtls.onConnect.subscribe(() => {
      const wire: SctpTransport = {
        send: (data) => (closed ? Promise.resolve() : dtls.send(data).catch(() => undefined)),
        close: () => undefined,
      }
      dtls.onData.subscribe((data) => wire.onData?.(data))
      const association = SCTP.server(wire, 5000)
      sctp = association
      const send = (ppid: number, data: Buffer): Promise<void> =>
        closed ? Promise.reject(new Error('A conexão caiu.')) : association.send(0, ppid, data)
      const opened: DirectChannel = {
        onText: () => undefined,
        onBinary: () => undefined,
        onClose: () => undefined,
        sendText: (text) => send(PPID_TEXT, Buffer.from(text, 'utf8')),
        sendBinary: (data) => send(PPID_BINARY, data),
        close,
      }
      channel = opened
      association.onReceive.subscribe((stream, ppid, data) => {
        if (stream !== 0 || closed) return
        if (ppid === PPID_TEXT) opened.onText(data.toString('utf8'))
        else if (ppid === PPID_BINARY) opened.onBinary(data)
      })
      this.onChannel(opened)
      void association.start(5000).catch(close)
    })
    return {
      address,
      port,
      seen: Date.now(),
      receive: (data) => transport.onData(data, [address, port]),
      close,
    }
  }

  close(): void {
    if (this.sweep) clearInterval(this.sweep)
    this.sweep = null
    for (const peer of [...this.peers.values()]) peer.close()
    this.socket.removeAllListeners('message')
    // Um instante para a despedida sair antes de fechar a porta.
    setTimeout(() => {
      try {
        this.socket.close()
      } catch {
        // já estava fechado
      }
    }, 300)
  }
}
