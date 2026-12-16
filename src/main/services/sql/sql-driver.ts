import { readFile } from 'node:fs/promises'
import type { Connection as MysqlConnection, FieldPacket, ResultSetHeader } from 'mysql2/promise'
import type { Client as PgClient, QueryArrayResult } from 'pg'
import {
  canWrapWithLimit,
  transportProblem,
  type SchemaColumn,
  type SchemaTable,
  type SqlCell,
  type SqlColumnInfo,
  type SqlConnection,
  type SqlResult,
} from '../../../shared/sql'
import { openSqlite } from './sqlite-driver'
import type { SchemaIndex } from '@shared/sql-schema'

export interface RunOptions {
  /** Roda dentro de uma transação só de leitura (desfeita no fim). */
  readOnly: boolean
  /**
   * Alteração em prévia: roda numa transação que fica aberta. Quem chamou
   * decide com `commit()` ou `rollback()` (use uma sessão só para isso).
   */
  hold?: boolean
  maxRows: number
  timeoutMs: number
}

/** Uma sessão aberta num banco. */
export interface SqlDriver {
  run(statements: string[], options: RunOptions): Promise<SqlResult>
  databases(): Promise<string[]>
  tables(): Promise<SchemaTable[]>
  columns(table: string): Promise<SchemaColumn[]>
  indexes(table: string): Promise<SchemaIndex[]>
  /** Plano de execução, sem executar. */
  explain(statement: string): Promise<SqlResult>
  /** Fecha a transação aberta por `run({ hold: true })`. */
  commit(): Promise<void>
  rollback(): Promise<void>
  /**
   * Pede ao servidor, por outra conexão, que pare o comando em andamento
   * (KILL QUERY no MySQL, pg_cancel_backend no PostgreSQL). Fechar a conexão
   * só não basta: o servidor pode continuar rodando a consulta.
   */
  cancelServer(): Promise<void>
  close(): Promise<void>
}

export class SqlTimeoutError extends Error {}

const BUFFER_PREVIEW = 32

/** Valor do banco → algo que a tela mostra e o IPC transporta. */
export function toCell(v: unknown): SqlCell {
  if (v === null || v === undefined) return null
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') return v
  if (typeof v === 'bigint') return v.toString()
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? String(v) : v.toISOString()
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
    const b = Buffer.from(v)
    const hex = b.subarray(0, BUFFER_PREVIEW).toString('hex')
    return `0x${hex}${b.length > BUFFER_PREVIEW ? `… (${b.length} bytes)` : ''}`
  }
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}

const strip = (s: string): string => s.trim().replace(/;+\s*$/, '')

/** SSL da conexão, com o certificado da empresa quando há um. */
async function sslOptions(conn: SqlConnection): Promise<{ rejectUnauthorized: boolean; ca?: Buffer } | null> {
  if (!conn.ssl) return null
  if (!conn.sslCa) return { rejectUnauthorized: conn.sslVerify }
  try {
    return { rejectUnauthorized: conn.sslVerify, ca: await readFile(conn.sslCa) }
  } catch {
    throw new Error(`Não achei o certificado em ${conn.sslCa}.`)
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => void): Promise<T> {
  let timer: NodeJS.Timeout
  const guard = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout()
      reject(new SqlTimeoutError(`Passou de ${Math.round(ms / 1000)} s: a consulta foi cancelada.`))
    }, ms)
  })
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer))
}

function finish(
  columns: SqlColumnInfo[],
  rows: unknown[][],
  max: number,
  started: number,
  affected: number | null,
  messages: string[],
): SqlResult {
  return {
    columns,
    rows: rows.slice(0, max).map((r) => r.map(toCell)),
    rowCount: affected ?? rows.length,
    truncated: rows.length > max,
    affected,
    ms: Date.now() - started,
    messages,
  }
}

// ---------------------------------------------------------------- MySQL

async function openMysql(
  conn: SqlConnection,
  password: string | null,
  database?: string,
): Promise<SqlDriver> {
  const mysql = await import('mysql2/promise')
  let c: MysqlConnection | null = null
  const db = database ?? conn.database
  const ssl = await sslOptions(conn)
  const options = {
    host: conn.host,
    port: conn.port,
    user: conn.user,
    password: password ?? undefined,
    ssl: ssl ?? undefined,
    connectTimeout: 10_000,
    // Um servidor falso poderia pedir "LOAD DATA LOCAL" para ler arquivos deste computador.
    flags: ['-LOCAL_FILES'],
  }
  const connect = async () => {
    c = await mysql.createConnection({
      ...options,
      database: db || undefined,
      dateStrings: true,
      supportBigNumbers: true,
      bigNumberStrings: true,
      multipleStatements: false,
    })
    return c
  }
  await connect()
  const live = async (): Promise<MysqlConnection> => c ?? (await connect())
  const kill = () => {
    c?.destroy()
    c = null
  }
  let inTx = false
  const cancelServer = async () => {
    const id = c?.threadId
    if (!id) return
    const side = await mysql.createConnection(options).catch(() => null)
    if (!side) return
    await side.query(`KILL QUERY ${Number(id)}`).catch(() => undefined)
    await side.end().catch(() => side.destroy())
  }
  // Com parâmetros: comando preparado no servidor (o valor nunca vira texto do SQL).
  const query = async (sql: string, values?: unknown[]): Promise<[unknown, FieldPacket[]]> =>
    (values
      ? (await live()).execute({ sql, rowsAsArray: true, values })
      : (await live()).query({ sql, rowsAsArray: true })) as Promise<[unknown, FieldPacket[]]>

  const runOne = (statement: string) => query(strip(statement))

  return {
    async run(statements, opts) {
      const started = Date.now()
      const messages: string[] = []
      let last: SqlResult | null = null
      const work = async () => {
        // Limite de linhas do próprio servidor: vale para SELECT sem LIMIT e respeita o ORDER BY.
        await query(`SET SESSION sql_select_limit = ${opts.maxRows + 1}`)
        // Limite de tempo no servidor: MySQL 8 (só SELECT, em ms) e MariaDB (qualquer comando, em s).
        await query(`SET SESSION MAX_EXECUTION_TIME = ${Math.round(opts.timeoutMs)}`).catch(() => undefined)
        await query(`SET SESSION max_statement_time = ${Math.ceil(opts.timeoutMs / 1000)}`).catch(
          () => undefined,
        )
        if (opts.readOnly) await query('START TRANSACTION READ ONLY')
        else if (opts.hold) {
          await query('START TRANSACTION')
          inTx = true
        }
        try {
          for (const st of statements) {
            const [rows, fields] = await runOne(st)
            if (Array.isArray(rows)) {
              last = finish(
                (fields ?? []).map((f) => ({
                  name: f.name,
                  type: MYSQL_TYPES[Number(f.columnType)] ?? String(f.columnType ?? ''),
                })),
                rows as unknown[][],
                opts.maxRows,
                started,
                null,
                messages,
              )
              messages.push(
                `${(rows as unknown[]).length > opts.maxRows ? `mais de ${opts.maxRows}` : (rows as unknown[]).length} linhas`,
              )
            } else {
              const h = rows as ResultSetHeader
              last = finish([], [], opts.maxRows, started, h.affectedRows ?? 0, messages)
              messages.push(`${h.affectedRows ?? 0} linhas afetadas`)
            }
          }
        } catch (err) {
          // Prévia que falhou no meio: desfaz o que já tinha rodado.
          if (inTx) {
            inTx = false
            await query('ROLLBACK').catch(() => undefined)
          }
          throw err
        } finally {
          if (opts.readOnly) await query('ROLLBACK').catch(() => undefined)
          await query('SET SESSION sql_select_limit = DEFAULT').catch(() => undefined)
        }
      }
      await withTimeout(work(), opts.timeoutMs + 2000, () => {
        void cancelServer().finally(kill)
      })
      return { ...(last ?? finish([], [], 0, started, null, messages)), ms: Date.now() - started, messages }
    },
    async commit() {
      if (!inTx) return
      inTx = false
      await query('COMMIT')
    },
    async rollback() {
      if (!inTx) return
      inTx = false
      await query('ROLLBACK').catch(() => kill())
    },
    cancelServer,
    async databases() {
      const [rows] = await query('SHOW DATABASES')
      return (rows as unknown[][])
        .map((r) => String(r[0]))
        .filter((d) => !['information_schema', 'mysql', 'performance_schema', 'sys'].includes(d))
    },
    async tables() {
      if (!db) return []
      const [rows] = await query(
        'SELECT TABLE_NAME, TABLE_TYPE, TABLE_ROWS FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME',
        [db],
      )
      return (rows as unknown[][]).map((r) => ({
        name: String(r[0]),
        kind: /VIEW/i.test(String(r[1])) ? 'view' : 'table',
        rows: r[2] === null ? null : Number(r[2]),
      }))
    },
    async columns(table) {
      const [rows] = await query(
        `SELECT c.COLUMN_NAME, c.COLUMN_TYPE, c.IS_NULLABLE, c.COLUMN_KEY, c.COLUMN_DEFAULT,
                MAX(CONCAT(k.REFERENCED_TABLE_NAME, '.', k.REFERENCED_COLUMN_NAME))
           FROM information_schema.COLUMNS c
           LEFT JOIN information_schema.KEY_COLUMN_USAGE k
             ON k.TABLE_SCHEMA = c.TABLE_SCHEMA AND k.TABLE_NAME = c.TABLE_NAME
            AND k.COLUMN_NAME = c.COLUMN_NAME AND k.REFERENCED_TABLE_NAME IS NOT NULL
          WHERE c.TABLE_SCHEMA = ? AND c.TABLE_NAME = ?
          GROUP BY c.COLUMN_NAME, c.COLUMN_TYPE, c.IS_NULLABLE, c.COLUMN_KEY, c.COLUMN_DEFAULT, c.ORDINAL_POSITION
          ORDER BY c.ORDINAL_POSITION`,
        [db, table],
      )
      return (rows as unknown[][]).map((r) => ({
        name: String(r[0]),
        type: String(r[1]),
        nullable: r[2] === 'YES',
        key: r[5] ? 'FK' : r[3] === 'PRI' ? 'PK' : r[3] === 'UNI' ? 'UQ' : '',
        ref: r[5] ? String(r[5]) : null,
        default: r[4] === null ? null : String(r[4]),
      }))
    },
    async indexes(table) {
      const [rows] = await query(
        `SELECT INDEX_NAME, MIN(NON_UNIQUE), GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX SEPARATOR '\n')
           FROM information_schema.STATISTICS
          WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?
          GROUP BY INDEX_NAME
          ORDER BY INDEX_NAME`,
        [db, table],
      )
      return (rows as unknown[][]).map((r) => ({
        name: String(r[0]),
        unique: Number(r[1]) === 0,
        columns: r[2] ? String(r[2]).split('\n').filter(Boolean) : [],
      }))
    },
    async explain(statement) {
      const started = Date.now()
      // EXPLAIN não executa, mas fica dentro de uma transação só leitura do mesmo jeito.
      await query('START TRANSACTION READ ONLY')
      try {
        const [rows, fields] = await query(`EXPLAIN ${strip(statement)}`)
        return finish(
          (fields ?? []).map((f) => ({ name: f.name })),
          rows as unknown[][],
          200,
          started,
          null,
          [],
        )
      } finally {
        await query('ROLLBACK').catch(() => undefined)
      }
    },
    async close() {
      const current = c as MysqlConnection | null
      c = null
      await current?.end().catch(() => current.destroy())
    },
  }
}

// ---------------------------------------------------------------- PostgreSQL

const RAW_TYPES = new Set([20, 1082, 1083, 1114, 1184, 1266, 1700])

async function openPostgres(
  conn: SqlConnection,
  password: string | null,
  database?: string,
): Promise<SqlDriver> {
  const pg = await import('pg')
  let c: PgClient | null = null
  const ssl = await sslOptions(conn)
  const options = {
    host: conn.host,
    port: conn.port,
    user: conn.user,
    password: password ?? undefined,
    database: database || conn.database || 'postgres',
    ssl: ssl ?? false,
    connectionTimeoutMillis: 10_000,
    application_name: 'All in One Dev',
  }
  const connect = async () => {
    const client = new pg.Client({
      ...options,
      // Datas, bigint e numeric chegam como texto: sem fuso nem perda de precisão.
      types: {
        getTypeParser: ((oid: number, format?: string) =>
          RAW_TYPES.has(oid) ? (v: string) => v : pg.types.getTypeParser(oid, format as 'text')) as never,
      },
    })
    client.on('error', () => {
      if (c === client) c = null
    })
    await client.connect()
    c = client
    return client
  }
  await connect()
  const live = async (): Promise<PgClient> => c ?? (await connect())
  const kill = () => {
    const current = c
    c = null
    void current?.end().catch(() => undefined)
  }
  let inTx = false
  const cancelServer = async () => {
    const pid = (c as (PgClient & { processID?: number }) | null)?.processID
    if (!pid) return
    const side = new pg.Client(options)
    try {
      await side.connect()
      await side.query('SELECT pg_cancel_backend($1)', [pid])
    } catch {
      // sem permissão ou sem rede: fechar a conexão ainda encerra a sessão
    } finally {
      await side.end().catch(() => undefined)
    }
  }
  // Protocolo estendido: o servidor aceita um comando só por chamada, mesmo que o texto traga ";".
  const q = async (text: string, values: unknown[] = []) =>
    (await live()).query({ text, values, rowMode: 'array', queryMode: 'extended' } as never) as Promise<
      QueryArrayResult<unknown[]>
    >

  /**
   * Leitura pelo cursor: busca só as linhas do limite (mais uma, para saber se
   * havia mais) e mantém a ordem e o resto do comando como foram escritos.
   */
  const runOne = async (statement: string, opts: RunOptions) => {
    if (!opts.readOnly || !canWrapWithLimit(statement, 'postgres')) return q(strip(statement))
    await q(`DECLARE aio_c NO SCROLL CURSOR FOR ${strip(statement)}`)
    try {
      return await q(`FETCH FORWARD ${opts.maxRows + 1} FROM aio_c`)
    } finally {
      await q('CLOSE aio_c').catch(() => undefined)
    }
  }

  return {
    async run(statements, opts) {
      const started = Date.now()
      const messages: string[] = []
      let last: SqlResult | null = null
      const work = async () => {
        if (opts.readOnly || opts.hold) {
          await q(opts.readOnly ? 'BEGIN TRANSACTION READ ONLY' : 'BEGIN')
          if (opts.hold) inTx = true
          await q(`SET LOCAL statement_timeout = ${Math.round(opts.timeoutMs)}`)
        }
        try {
          for (const st of statements) {
            const r = await runOne(st, opts)
            const isRows = Array.isArray(r.fields) && r.fields.length > 0
            const affected = /^(INSERT|UPDATE|DELETE|MERGE|COPY)/.test(r.command ?? '')
              ? (r.rowCount ?? 0)
              : null
            last = finish(
              isRows
                ? r.fields.map((f) => ({
                    name: f.name,
                    type: PG_TYPES[f.dataTypeID] ?? String(f.dataTypeID),
                  }))
                : [],
              isRows ? (r.rows as unknown[][]) : [],
              opts.maxRows,
              started,
              affected,
              messages,
            )
            messages.push(
              affected !== null
                ? `${r.command}: ${affected} linhas afetadas`
                : isRows
                  ? `${r.rows.length > opts.maxRows ? `mais de ${opts.maxRows}` : r.rows.length} linhas`
                  : (r.command ?? 'ok'),
            )
          }
        } catch (err) {
          if (inTx) {
            inTx = false
            await q('ROLLBACK').catch(() => undefined)
          }
          throw err
        } finally {
          if (opts.readOnly) await q('ROLLBACK').catch(() => undefined)
        }
      }
      await withTimeout(work(), opts.timeoutMs + 2000, () => {
        void cancelServer().finally(kill)
      })
      return { ...(last ?? finish([], [], 0, started, null, messages)), ms: Date.now() - started, messages }
    },
    async commit() {
      if (!inTx) return
      inTx = false
      await q('COMMIT')
    },
    async rollback() {
      if (!inTx) return
      inTx = false
      await q('ROLLBACK').catch(() => kill())
    },
    cancelServer,
    async databases() {
      const r = await q('SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn ORDER BY 1')
      return (r.rows as unknown[][]).map((x) => String(x[0]))
    },
    async tables() {
      const r = await q(
        `SELECT n.nspname, c.relname, c.relkind, c.reltuples::bigint
           FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relkind IN ('r', 'p', 'v', 'm')
            AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%'
          ORDER BY (n.nspname = 'public') DESC, 1, 2`,
      )
      return (r.rows as unknown[][]).map((x) => ({
        name: x[0] === 'public' ? String(x[1]) : `${x[0]}.${x[1]}`,
        kind: x[2] === 'v' || x[2] === 'm' ? 'view' : 'table',
        rows: x[3] === null || Number(x[3]) < 0 ? null : Number(x[3]),
      }))
    },
    async columns(table) {
      const [schema, name] = table.includes('.') ? table.split('.', 2) : ['public', table]
      const r = await q(
        `SELECT a.attname, format_type(a.atttypid, a.atttypmod), NOT a.attnotnull, pg_get_expr(d.adbin, d.adrelid),
                (SELECT CASE con.contype WHEN 'p' THEN 'PK' WHEN 'f' THEN 'FK' ELSE 'UQ' END
                   FROM pg_constraint con
                  WHERE con.conrelid = a.attrelid AND a.attnum = ANY (con.conkey) AND con.contype IN ('p', 'f', 'u')
                  ORDER BY CASE con.contype WHEN 'p' THEN 0 WHEN 'f' THEN 1 ELSE 2 END LIMIT 1),
                (SELECT ft.relname || '.' || fa.attname
                   FROM pg_constraint con
                   JOIN pg_class ft ON ft.oid = con.confrelid
                   JOIN pg_attribute fa ON fa.attrelid = con.confrelid
                    AND fa.attnum = con.confkey[array_position(con.conkey, a.attnum)]
                  WHERE con.conrelid = a.attrelid AND con.contype = 'f' AND a.attnum = ANY (con.conkey) LIMIT 1)
           FROM pg_attribute a
           JOIN pg_class c ON c.oid = a.attrelid
           JOIN pg_namespace n ON n.oid = c.relnamespace
           LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
          WHERE n.nspname = $1 AND c.relname = $2 AND a.attnum > 0 AND NOT a.attisdropped
          ORDER BY a.attnum`,
        [schema, name],
      )
      return (r.rows as unknown[][]).map((x) => ({
        name: String(x[0]),
        type: String(x[1]),
        nullable: x[2] === true,
        key: (x[4] as SchemaColumn['key']) ?? '',
        ref: x[5] ? String(x[5]) : null,
        default: x[3] === null ? null : String(x[3]),
      }))
    },
    async indexes(table) {
      const [schema, name] = table.includes('.') ? table.split('.', 2) : ['public', table]
      const r = await q(
        `SELECT i.relname, ix.indisunique,
                array_remove(array_agg(a.attname::text ORDER BY k.ord), NULL)
           FROM pg_index ix
           JOIN pg_class t ON t.oid = ix.indrelid
           JOIN pg_namespace n ON n.oid = t.relnamespace
           JOIN pg_class i ON i.oid = ix.indexrelid
           CROSS JOIN LATERAL unnest(ix.indkey) WITH ORDINALITY AS k(attnum, ord)
           LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum AND k.attnum > 0
          WHERE n.nspname = $1 AND t.relname = $2
          GROUP BY i.relname, ix.indisunique
          ORDER BY 1`,
        [schema, name],
      )
      return (r.rows as unknown[][]).map((x) => ({
        name: String(x[0]),
        unique: x[1] === true,
        columns: Array.isArray(x[2]) ? (x[2] as unknown[]).map(String) : [],
      }))
    },
    async explain(statement) {
      const started = Date.now()
      await q('BEGIN TRANSACTION READ ONLY')
      try {
        const r = await q(`EXPLAIN ${strip(statement)}`)
        return finish([{ name: 'plano' }], r.rows as unknown[][], 500, started, null, [])
      } finally {
        await q('ROLLBACK').catch(() => undefined)
      }
    },
    async close() {
      const current = c
      c = null
      await current?.end().catch(() => undefined)
    },
  }
}

export function openDriver(
  conn: SqlConnection,
  password: string | null,
  database?: string,
): Promise<SqlDriver> {
  const problem = transportProblem(conn)
  if (problem) return Promise.reject(new Error(problem))
  // SQLite: o arquivo neste computador, num processo separado.
  if (conn.engine === 'sqlite') return openSqlite(conn)
  return conn.engine === 'postgres'
    ? openPostgres(conn, password, database)
    : openMysql(conn, password, database)
}

/** Mensagem de erro do banco em português, sem expor a senha. */
/** Nome do tipo de coluna do MySQL (o driver devolve o código do protocolo). */
const MYSQL_TYPES: Record<number, string> = {
  0: 'decimal',
  1: 'tinyint',
  2: 'smallint',
  3: 'int',
  4: 'float',
  5: 'double',
  6: 'null',
  7: 'timestamp',
  8: 'bigint',
  9: 'mediumint',
  10: 'date',
  11: 'time',
  12: 'datetime',
  13: 'year',
  15: 'varchar',
  16: 'bit',
  245: 'json',
  246: 'decimal',
  247: 'enum',
  248: 'set',
  249: 'tinyblob',
  250: 'mediumblob',
  251: 'longblob',
  252: 'text',
  253: 'varchar',
  254: 'char',
  255: 'geometry',
}

/** Nome do tipo do PostgreSQL pelos oids mais comuns. */
const PG_TYPES: Record<number, string> = {
  16: 'bool',
  17: 'bytea',
  18: 'char',
  19: 'name',
  20: 'int8',
  21: 'int2',
  23: 'int4',
  25: 'text',
  26: 'oid',
  114: 'json',
  700: 'float4',
  701: 'float8',
  1042: 'bpchar',
  1043: 'varchar',
  1082: 'date',
  1083: 'time',
  1114: 'timestamp',
  1184: 'timestamptz',
  1186: 'interval',
  1266: 'timetz',
  1700: 'numeric',
  2950: 'uuid',
  3802: 'jsonb',
  1000: 'bool[]',
  1007: 'int4[]',
  1009: 'text[]',
  1015: 'varchar[]',
}

export function describeDbError(err: unknown, password?: string | null): string {
  const e = err as { code?: string; errno?: number; message?: string } | null
  let msg = e?.message ?? String(err)
  if (password && password.length >= 3) msg = msg.split(password).join('•••')
  const code = e?.code ?? ''
  // SQLite
  if (/database is locked|SQLITE_BUSY/i.test(msg))
    return 'O arquivo está em uso por outro programa. Tente de novo.'
  if (/attempt to write a readonly database|query_only/i.test(msg))
    return 'O SQLite recusou: a consulta rodou em modo só leitura e tentou alterar dados.'
  if (/file is not a database|file is encrypted/i.test(msg)) return 'Este arquivo não é um banco SQLite.'
  if (/unable to open database file/i.test(msg))
    return 'Não consegui abrir o arquivo (existe? tem permissão?).'
  if (code === 'ECONNREFUSED') return 'Conexão recusada: o banco está no ar e a porta está certa?'
  if (code === 'ENOTFOUND') return 'Host não encontrado. Precisa de VPN?'
  if (code === 'ETIMEDOUT' || /timeout expired|connect ETIMEDOUT/i.test(msg))
    return 'O banco não respondeu a tempo. Precisa de VPN?'
  if (e?.errno === 1045 || code === '28P01') return 'Usuário ou senha recusados pelo banco.'
  if (/client password must be a string/i.test(msg))
    return 'Esta conexão está sem senha guardada. Edite a conexão e digite a senha.'
  if (e?.errno === 1049 || code === '3D000') return 'Banco não encontrado.'
  if (e?.errno === 1792 || code === '25006')
    return 'O banco recusou: a consulta rodou em modo só leitura e tentou alterar dados.'
  if (/self[- ]signed|unable to verify|certificate/i.test(msg))
    return `Certificado não confiável (${msg}). Se for interno, desligue "Conferir certificado".`
  return msg
}
