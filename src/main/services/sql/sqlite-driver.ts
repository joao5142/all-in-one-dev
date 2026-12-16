/**
 * SqlDriver para SQLite: um arquivo deste computador, aberto num processo
 * separado (src/main/sqlite-process.ts). Tempo esgotado ou "Cancelar" encerram o
 * processo, porque o SQLite não para uma consulta pela metade.
 */
import { open, stat } from 'node:fs/promises'
import { isSqlitePath, type SqlConnection, type SqlResult } from '../../../shared/sql'
import type { SqliteRequest, SqliteRunResult } from './sqlite-core'
import { SqlTimeoutError, toCell, type SqlDriver } from './sql-driver'

/** Canal com o processo do SQLite (ou, nos testes, com o SQLite no mesmo processo). */
export interface SqliteChannel {
  request(req: SqliteRequest | { op: 'close' }): Promise<unknown>
  terminate(): void
}
export type SqliteSpawn = (file: string) => Promise<SqliteChannel>

const HEADER = Buffer.from('SQLite format 3\0', 'latin1')

/** O arquivo existe, é um arquivo comum e começa com o cabeçalho do SQLite. */
export async function checkSqliteFile(file: string): Promise<void> {
  if (!isSqlitePath(file)) throw new Error('Escolha um arquivo .sqlite, .sqlite3 ou .db (caminho completo).')
  const info = await stat(file).catch(() => null)
  if (!info) throw new Error('Arquivo não encontrado.')
  if (!info.isFile()) throw new Error('O caminho não é um arquivo.')
  if (info.size === 0) return // banco vazio: o SQLite cria a estrutura ao gravar
  const fh = await open(file, 'r')
  try {
    const buf = Buffer.alloc(HEADER.length)
    await fh.read(buf, 0, buf.length, 0)
    if (!buf.equals(HEADER)) throw new Error('Este arquivo não é um banco SQLite.')
  } finally {
    await fh.close()
  }
}

/**
 * Quem abre o processo do SQLite: o app liga na inicialização (src/main/sqlite-process.ts).
 * Fica de fora deste arquivo porque depende do Electron.
 */
let defaultSpawn: SqliteSpawn = async () => {
  throw new Error('SQLite indisponível: o processo do SQLite não foi configurado.')
}
export function setSqliteSpawn(spawn: SqliteSpawn): void {
  defaultSpawn = spawn
}

export async function openSqlite(conn: SqlConnection, spawn?: SqliteSpawn): Promise<SqlDriver> {
  spawn ??= defaultSpawn
  const file = conn.database
  await checkSqliteFile(file)
  let channel: SqliteChannel | null = null
  let held = false
  const live = async () => (channel ??= await spawn(file))
  const kill = () => {
    channel?.terminate()
    channel = null
    held = false
  }
  const call = async <T>(req: SqliteRequest, timeoutMs = 30_000): Promise<T> => {
    const ch = await live()
    let timer: NodeJS.Timeout | undefined
    const guard = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        // Primeiro o motivo certo (tempo), depois encerra a thread.
        reject(new SqlTimeoutError(`Passou de ${Math.round(timeoutMs / 1000)} s: a consulta foi cancelada.`))
        kill()
      }, timeoutMs)
    })
    try {
      return (await Promise.race([ch.request(req), guard])) as T
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    async run(statements, opts) {
      const started = Date.now()
      const r = await call<SqliteRunResult>(
        { op: 'run', statements, readOnly: opts.readOnly, hold: Boolean(opts.hold), maxRows: opts.maxRows },
        opts.timeoutMs,
      )
      if (opts.hold && !opts.readOnly) held = true
      const result: SqlResult = {
        columns: r.columns,
        rows: r.rows.slice(0, opts.maxRows).map((row) => row.map(toCell)),
        rowCount: r.affected ?? r.rows.length,
        truncated: r.rows.length > opts.maxRows,
        affected: r.affected,
        ms: Date.now() - started,
        messages: r.messages,
      }
      return result
    },
    async commit() {
      if (!held) return
      held = false
      await call({ op: 'commit' })
    },
    async rollback() {
      if (!held) return
      held = false
      await call({ op: 'rollback' }).catch(() => kill())
    },
    async cancelServer() {
      kill()
    },
    async databases() {
      return ['main']
    },
    async tables() {
      return call({ op: 'tables' })
    },
    async columns(table) {
      return call({ op: 'columns', table })
    },
    async indexes(table) {
      return call({ op: 'indexes', table })
    },
    async explain(statement) {
      const started = Date.now()
      const rows = await call<string[][]>({ op: 'explain', statement })
      return {
        columns: [{ name: 'plano' }],
        rows,
        rowCount: rows.length,
        truncated: false,
        affected: null,
        ms: Date.now() - started,
        messages: [],
      }
    },
    async close() {
      const ch = channel
      channel = null
      held = false
      if (!ch) return
      await Promise.race([ch.request({ op: 'close' }), new Promise((r) => setTimeout(r, 1000))]).catch(
        () => undefined,
      )
      ch.terminate()
    },
  }
}
