/**
 * SQLite pelo módulo `node:sqlite` do Node (sem módulo nativo para compilar).
 * Roda num processo separado (src/main/sqlite-process.ts): uma consulta pesada não
 * trava o app e, se passar do tempo, o processo inteiro é encerrado (só isso para
 * de verdade uma consulta que está dentro do SQLite).
 *
 * As travas ficam no próprio SQLite, pelo autorizador (sqlite3_set_authorizer),
 * que confere cada tabela, coluna e função ANTES de o comando rodar:
 *  - leitura: só SELECT, leitura de colunas, funções comuns e os PRAGMA de schema;
 *  - alteração: tudo, menos abrir outro arquivo (ATTACH, VACUUM INTO), carregar
 *    extensão nativa, transação por conta própria e PRAGMA que mexe no motor.
 * Além disso: modo defensivo, limite de arquivos anexados = 0, extensões desligadas
 * e, na leitura, `PRAGMA query_only` dentro de uma transação desfeita no fim.
 */
import { DatabaseSync, type StatementSync } from 'node:sqlite'

export type SqliteRequest =
  | { op: 'run'; statements: string[]; readOnly: boolean; hold: boolean; maxRows: number }
  | { op: 'tables' }
  | { op: 'columns'; table: string }
  | { op: 'indexes'; table: string }
  | { op: 'explain'; statement: string }
  | { op: 'commit' }
  | { op: 'rollback' }

export type SqliteValue = string | number | boolean | null | Uint8Array

export interface SqliteRunResult {
  columns: { name: string; type?: string }[]
  rows: SqliteValue[][]
  /** Linhas lidas (até o limite + 1) ou afetadas. */
  total: number
  affected: number | null
  messages: string[]
}

export class SqliteDenied extends Error {}

/** Códigos do autorizador do SQLite (sqlite3.h; fixos desde sempre). */
const C = {
  SQLITE_OK: 0,
  SQLITE_DENY: 1,
  SQLITE_PRAGMA: 19,
  SQLITE_READ: 20,
  SQLITE_SELECT: 21,
  SQLITE_TRANSACTION: 22,
  SQLITE_ATTACH: 24,
  SQLITE_DETACH: 25,
  SQLITE_FUNCTION: 31,
  SQLITE_SAVEPOINT: 32,
  SQLITE_RECURSIVE: 33,
} as const

/** PRAGMA que só descrevem o schema: liberados também na leitura (ex.: pragma_table_info). */
const SCHEMA_PRAGMAS = new Set([
  'table_info',
  'table_xinfo',
  'table_list',
  'index_list',
  'index_info',
  'index_xinfo',
  'foreign_key_list',
])
/** PRAGMA que mudam o motor ou apontam para arquivos: nunca, nem com o cadeado aberto. */
const BLOCKED_PRAGMAS = new Set([
  'writable_schema',
  'trusted_schema',
  'query_only',
  'schema_version',
  'temp_store_directory',
  'data_store_directory',
  'mmap_size',
  'cell_size_check',
])
const BLOCKED_FUNCTIONS = new Set(['load_extension', 'fts3_tokenizer', 'readfile', 'writefile', 'edit'])

const READ_ACTIONS = new Set<number>([C.SQLITE_SELECT, C.SQLITE_READ, C.SQLITE_RECURSIVE])

type Mode = 'read' | 'write'

/** O que o autorizador decide para cada pedaço de um comando. */
export function authorize(mode: Mode, action: number, arg1: string | null, arg2: string | null): number {
  // Nunca: outro arquivo, transação por fora do app, extensão nativa.
  if (action === C.SQLITE_ATTACH || action === C.SQLITE_DETACH) return C.SQLITE_DENY
  if (action === C.SQLITE_TRANSACTION || action === C.SQLITE_SAVEPOINT) return C.SQLITE_DENY
  if (action === C.SQLITE_FUNCTION)
    return BLOCKED_FUNCTIONS.has(String(arg2 ?? '').toLowerCase()) ? C.SQLITE_DENY : C.SQLITE_OK
  if (action === C.SQLITE_PRAGMA) {
    const name = String(arg1 ?? '').toLowerCase()
    if (SCHEMA_PRAGMAS.has(name)) return C.SQLITE_OK
    if (mode === 'write' && !BLOCKED_PRAGMAS.has(name)) return C.SQLITE_OK
    return C.SQLITE_DENY
  }
  if (READ_ACTIONS.has(action)) return C.SQLITE_OK
  return mode === 'write' ? C.SQLITE_OK : C.SQLITE_DENY
}

/** INTEGER do SQLite vem como bigint: vira número quando cabe sem perder precisão. */
function cell(v: unknown): SqliteValue {
  if (typeof v === 'bigint') return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString()
  if (v === undefined) return null
  return v as SqliteValue
}

const strip = (s: string): string => s.trim().replace(/;+\s*$/, '')

export class SqliteCore {
  private readonly db: DatabaseSync
  private inTx = false

  constructor(file: string) {
    this.db = new DatabaseSync(file, {
      // Recusa o que pode corromper o arquivo (ex.: escrever direto no schema).
      defensive: true,
      allowExtension: false,
      timeout: 5000,
    } as ConstructorParameters<typeof DatabaseSync>[1])
    const limits = (this.db as unknown as { limits?: Record<string, number> }).limits
    if (limits) limits.attach = 0
    this.db.exec('PRAGMA foreign_keys = ON')
  }

  private guard(mode: Mode): void {
    const db = this.db as unknown as {
      setAuthorizer?: (fn: ((a: number, b: string | null, c: string | null) => number) | null) => void
    }
    if (typeof db.setAuthorizer !== 'function')
      throw new Error('Este Electron não tem o autorizador do SQLite (precisa do Node 24 embutido).')
    db.setAuthorizer((action, arg1, arg2) => authorize(mode, action, arg1, arg2))
  }

  private unguard(): void {
    ;(this.db as unknown as { setAuthorizer?: (fn: null) => void }).setAuthorizer?.(null)
  }

  /** Prepara já com as travas: o SQLite confere tudo aqui, antes de rodar. */
  private prepare(sql: string, mode: Mode): StatementSync {
    this.guard(mode)
    try {
      return this.db.prepare(sql)
    } catch (err) {
      if (/not authorized|authorization denied/i.test(String((err as Error)?.message)))
        throw new SqliteDenied(
          mode === 'read'
            ? 'O SQLite recusou: em modo só leitura, o comando tentou alterar algo ou usar um recurso bloqueado.'
            : 'O SQLite recusou: o comando usa um recurso bloqueado neste app (outro arquivo, transação própria ou extensão).',
        )
      throw err
    } finally {
      this.unguard()
    }
  }

  private runStatement(sql: string, mode: Mode, maxRows: number) {
    const st = this.prepare(strip(sql), mode)
    const columns = st
      .columns()
      .map((c) => ({ name: c.name, type: (c.type ?? '').toLowerCase() || undefined }))
    st.setReadBigInts(true)
    if (columns.length > 0) {
      st.setReturnArrays(true)
      const rows: SqliteValue[][] = []
      for (const row of st.iterate() as Iterable<unknown[]>) {
        rows.push(row.map(cell))
        if (rows.length > maxRows) break
      }
      return { columns, rows, affected: null as number | null }
    }
    const r = st.run()
    return { columns: [], rows: [] as SqliteValue[][], affected: Number(r.changes) }
  }

  run(statements: string[], readOnly: boolean, hold: boolean, maxRows: number): SqliteRunResult {
    const messages: string[] = []
    let last: SqliteRunResult = { columns: [], rows: [], total: 0, affected: null, messages }
    const mode: Mode = readOnly ? 'read' : 'write'
    if (readOnly || hold) {
      if (this.inTx) throw new Error('Há uma alteração em prévia esperando confirmação.')
      this.db.exec('BEGIN')
      if (readOnly) this.db.exec('PRAGMA query_only = ON')
      else this.inTx = true
    }
    try {
      for (const sql of statements) {
        const r = this.runStatement(sql, mode, maxRows)
        last = { ...r, total: r.affected ?? r.rows.length, messages }
        messages.push(
          r.affected !== null
            ? `${r.affected} linhas afetadas`
            : `${r.rows.length > maxRows ? `mais de ${maxRows}` : r.rows.length} linhas`,
        )
      }
      return last
    } catch (err) {
      if (this.inTx) {
        this.inTx = false
        this.safe('ROLLBACK')
      }
      throw err
    } finally {
      if (readOnly) {
        this.safe('PRAGMA query_only = OFF')
        this.safe('ROLLBACK')
      }
    }
  }

  private safe(sql: string): void {
    try {
      this.db.exec(sql)
    } catch {
      // nada a desfazer
    }
  }

  commit(): void {
    if (!this.inTx) return
    this.inTx = false
    this.db.exec('COMMIT')
  }

  rollback(): void {
    if (!this.inTx) return
    this.inTx = false
    this.safe('ROLLBACK')
  }

  /** Leitura do schema: também passa pelo autorizador de leitura. */
  private read(sql: string, ...params: (string | number)[]): unknown[][] {
    const st = this.prepare(sql, 'read')
    st.setReturnArrays(true)
    st.setReadBigInts(true)
    return (st.all(...params) as unknown as unknown[][]).map((r) => r.map(cell))
  }

  tables() {
    return this.read(
      `SELECT name, type FROM sqlite_schema
        WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
        ORDER BY name`,
    ).map((r) => ({ name: String(r[0]), kind: r[1] === 'view' ? 'view' : 'table', rows: null }))
  }

  columns(table: string) {
    const fks = new Map(
      this.read('SELECT "from", "table", "to" FROM pragma_foreign_key_list(?)', table).map((r) => [
        String(r[0]),
        `${r[1]}.${r[2] ?? 'rowid'}`,
      ]),
    )
    const unique = new Set<string>()
    for (const idx of this.read('SELECT name, "unique" FROM pragma_index_list(?)', table)) {
      if (Number(idx[1]) !== 1) continue
      const cols = this.read('SELECT name FROM pragma_index_info(?)', String(idx[0]))
      if (cols.length === 1) unique.add(String(cols[0][0]))
    }
    return this.read(
      'SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info(?) ORDER BY cid',
      table,
    ).map((r) => {
      const name = String(r[0])
      const ref = fks.get(name) ?? null
      return {
        name,
        type: String(r[1] ?? '').toLowerCase() || 'any',
        nullable: Number(r[2]) === 0 && Number(r[4]) === 0,
        key: Number(r[4]) > 0 ? 'PK' : ref ? 'FK' : unique.has(name) ? 'UQ' : '',
        ref,
        default: r[3] === null ? null : String(r[3]),
      }
    })
  }

  indexes(table: string) {
    return this.read('SELECT name, "unique", origin FROM pragma_index_list(?)', table).map((r) => ({
      name: String(r[0]),
      unique: Number(r[1]) === 1,
      columns: this.read('SELECT name FROM pragma_index_info(?) ORDER BY seqno', String(r[0]))
        .map((c) => (c[0] === null ? '' : String(c[0])))
        .filter(Boolean),
    }))
  }

  explain(statement: string) {
    const rows = this.read(`EXPLAIN QUERY PLAN ${strip(statement)}`)
    return rows.map((r) => [String(r[3] ?? '')])
  }

  handle(req: SqliteRequest): unknown {
    switch (req.op) {
      case 'run':
        return this.run(req.statements, req.readOnly, req.hold, req.maxRows)
      case 'tables':
        return this.tables()
      case 'columns':
        return this.columns(req.table)
      case 'indexes':
        return this.indexes(req.table)
      case 'explain':
        return this.explain(req.statement)
      case 'commit':
        return this.commit()
      case 'rollback':
        return this.rollback()
    }
  }

  close(): void {
    this.safe('ROLLBACK')
    this.db.close()
  }
}
