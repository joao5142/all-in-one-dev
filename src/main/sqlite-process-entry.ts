/**
 * Processo do SQLite (utilityProcess do Electron). Fica num processo separado,
 * e não numa thread, porque uma consulta sem fim roda dentro do SQLite (código
 * nativo) e só encerrar o processo para ela de verdade.
 */
import { SqliteCore, SqliteDenied, type SqliteRequest } from './services/sql/sqlite-core'

interface ParentPort {
  on(event: 'message', listener: (e: { data: unknown }) => void): void
  postMessage(message: unknown): void
}
const port = (process as unknown as { parentPort?: ParentPort }).parentPort
if (!port) throw new Error('sqlite-process roda só como utilityProcess')

let core: SqliteCore | null = null

port.on('message', ({ data }) => {
  const msg = data as { open?: string; id?: number; req?: SqliteRequest | { op: 'close' } }
  if (typeof msg.open === 'string') {
    try {
      core = new SqliteCore(msg.open)
      port.postMessage({ ready: true })
    } catch (err) {
      const e = err as { message?: string; code?: string }
      port.postMessage({ ready: false, error: { message: e?.message ?? String(err), code: e?.code } })
    }
    return
  }
  if (typeof msg.id !== 'number' || !msg.req) return
  try {
    if (!core) throw new Error('O arquivo não abriu.')
    if (msg.req.op === 'close') {
      core.close()
      core = null
      port.postMessage({ id: msg.id, ok: true, value: null })
      return
    }
    port.postMessage({ id: msg.id, ok: true, value: core.handle(msg.req) })
  } catch (err) {
    const e = err as { message?: string; code?: string; errcode?: number }
    port.postMessage({
      id: msg.id,
      ok: false,
      error: {
        message: e?.message ?? String(err),
        code: e?.code,
        errcode: e?.errcode,
        denied: err instanceof SqliteDenied,
      },
    })
  }
})
