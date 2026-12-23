/**
 * Partes internas do werift (WebRTC em TypeScript, MIT): só o DTLS e o SCTP. O pacote não
 * as exporta; o electron-vite resolve estes nomes e junta o código no app (electron.vite.config.ts).
 */
declare module '#werift/dtls' {
  export const CipherContext: {
    createSelfSignedCertificateWithKey(
      signature: { signature: number; hash: number },
      curve?: number,
    ): Promise<{ certPem: string; keyPem: string; signatureHash: { signature: number; hash: number } }>
  }
  export const HashAlgorithm: { sha256_4: number }
  export const SignatureAlgorithm: { ecdsa_3: number }
  export class DtlsServer {
    constructor(options: Record<string, unknown>)
    readonly onConnect: { subscribe(fn: () => void): unknown }
    readonly onData: { subscribe(fn: (data: Buffer) => void): unknown }
    readonly onError: { subscribe(fn: (error: Error) => void): unknown }
    readonly onClose: { subscribe(fn: () => void): unknown }
    send(data: Buffer): Promise<void>
    close(): void
  }
}
declare module '#werift/sctp' {
  export interface SctpTransport {
    onData?: (data: Buffer) => void
    send(data: Buffer): Promise<void>
    close(): void
  }
  export class SCTP {
    static server(transport: SctpTransport, port?: number): SCTP
    readonly onReceive: { subscribe(fn: (stream: number, ppid: number, data: Buffer) => void): unknown }
    start(remotePort?: number): Promise<void>
    send(stream: number, ppid: number, data: Buffer): Promise<void>
    stop(): Promise<void>
  }
}
