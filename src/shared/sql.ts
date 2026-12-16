/**
 * Cliente SQL: tipos das conexões, leitura de string de conexão e, principalmente,
 * a classificação do SQL (só leitura ou não). Arquivo puro, com testes.
 *
 * A classificação é a PRIMEIRA barreira. As outras ficam no banco: as consultas
 * de leitura rodam dentro de uma transação READ ONLY, com tempo e linhas limitados.
 */

import { isLoopbackHost } from './net'

export type SqlEngine = 'mysql' | 'postgres' | 'sqlite'
export type SqlEnv = 'local' | 'dev' | 'staging' | 'prod'
/** O que o agente pode fazer numa conexão. */
export type AgentAccess = 'none' | 'schema' | 'read' | 'write'

export const SQL_ENGINES: SqlEngine[] = ['mysql', 'postgres', 'sqlite']
export const SQL_ENVS: SqlEnv[] = ['local', 'dev', 'staging', 'prod']
export const ENGINE_LABEL: Record<SqlEngine, string> = {
  mysql: 'MySQL',
  postgres: 'PostgreSQL',
  sqlite: 'SQLite',
}
export const ENV_LABEL: Record<SqlEnv, string> = {
  local: 'local',
  dev: 'dev',
  staging: 'homologação',
  prod: 'produção',
}
export const DEFAULT_PORT: Record<SqlEngine, number> = { mysql: 3306, postgres: 5432, sqlite: 0 }

/** Extensões aceitas para um arquivo SQLite. */
export const SQLITE_EXTENSIONS = ['sqlite', 'sqlite3', 'db', 'db3', 's3db', 'sl3']

/** Banco que é um arquivo neste computador (SQLite): sem host, porta, usuário, senha nem SSL. */
export const isFileEngine = (engine: SqlEngine): boolean => engine === 'sqlite'

/** Comando que devolve a versão do banco (usado no "Testar"). */
export const VERSION_SQL: Record<SqlEngine, string> = {
  mysql: 'SELECT VERSION()',
  postgres: 'SELECT VERSION()',
  sqlite: "SELECT 'SQLite ' || sqlite_version()",
}

/** Nome curto do banco para a tela: no SQLite, só o nome do arquivo. */
export function databaseLabel(
  c: Pick<SqlConnection, 'engine' | 'database'>,
  database?: string | null,
): string {
  if (c.engine === 'sqlite') return c.database.split(/[\\/]/).pop() || c.database
  return database || c.database
}
export const ACCESS_LABEL: Record<AgentAccess, string> = {
  none: 'Nada',
  schema: 'Só o schema',
  read: 'Ler dados',
  write: 'Propor alterações',
}

/** O agente lê dados (não só o schema): "Ler dados" e "Propor alterações". */
export const agentReadsData = (agent: AgentAccess): boolean => agent === 'read' || agent === 'write'

/** Colunas que o agente vê como "•••" (o nome casa com o padrão; * vale qualquer coisa). */
export const DEFAULT_MASKS = [
  '*cpf*',
  '*cnpj*',
  '*email*',
  '*telefone*',
  '*phone*',
  '*senha*',
  '*password*',
  '*token*',
  '*secret*',
  '*passwd*',
  '*api_key*',
  '*apikey*',
  '*hash*',
  '*salt*',
]

/** Linhas e tempo máximos de uma consulta do agente e de uma consulta sua. */
export const AGENT_LIMITS = { rows: 500, timeoutMs: 15_000 }
export const USER_LIMITS = { rows: 1000, timeoutMs: 120_000 }

export interface SqlConnection {
  id: string
  /** Agrupa as conexões na lateral: "Loja Exemplo". */
  project: string
  env: SqlEnv
  engine: SqlEngine
  host: string
  port: number
  user: string
  /** Banco padrão (no PostgreSQL, o banco da conexão; no SQLite, o caminho do arquivo). */
  database: string
  ssl: boolean
  /** Conferir o certificado do servidor (desligue só para certificado interno). */
  sslVerify: boolean
  /** Arquivo .pem/.crt da autoridade da empresa (vazio = as do sistema). */
  sslCa: string
  /** Alterações rodam numa transação: mostra quantas linhas mudariam e você confirma ou desfaz. */
  previewWrites: boolean
  agent: AgentAccess
  masks: string[]
  /** Abas novas desta conexão abrem com o cadeado fechado (só leitura). */
  lockByDefault: boolean
  /** Há senha guardada (a senha em si nunca sai do processo principal). */
  hasPassword: boolean
}

/** O que a tela manda ao salvar. `password`: texto novo, `null` mantém a atual, `''` apaga. */
export type SqlConnectionInput = Omit<SqlConnection, 'id' | 'hasPassword'> & {
  id?: string
  password: string | null
}

export interface SqlColumnInfo {
  name: string
  type?: string
}

export type SqlCell = string | number | boolean | null

export interface SqlResult {
  columns: SqlColumnInfo[]
  rows: SqlCell[][]
  /** Linhas devolvidas (antes do corte) ou afetadas. */
  rowCount: number
  /** Havia mais linhas que o limite. */
  truncated: boolean
  /** Linhas alteradas por INSERT/UPDATE/DELETE. */
  affected: number | null
  ms: number
  /** Mensagens por comando, quando foram vários. */
  messages: string[]
}

export interface SchemaTable {
  /** Nome como se escreve no SQL (no PostgreSQL, "schema.tabela" fora do public). */
  name: string
  kind: 'table' | 'view'
  /** Estimativa de linhas (pode ser nula ou desatualizada). */
  rows: number | null
}

export interface SchemaColumn {
  name: string
  type: string
  nullable: boolean
  key: 'PK' | 'FK' | 'UQ' | ''
  /** Para FK: "tabela.coluna" referenciada. */
  ref: string | null
  default: string | null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown, max = 300): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function newConnectionId(): string {
  return `db-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function defaultsFor(env: SqlEnv): Pick<SqlConnection, 'agent' | 'lockByDefault' | 'previewWrites'> {
  // Produção: o agente começa vendo só o schema; ler dados é uma escolha explícita.
  return {
    agent: env === 'prod' ? 'schema' : 'read',
    lockByDefault: env === 'prod' || env === 'staging',
    previewWrites: env !== 'local',
  }
}

/**
 * Caminho absoluto de um arquivo SQLite com extensão conhecida (C:\\…, \\\\servidor\\… ou /…).
 * Quem abre ainda confere se o arquivo existe e se começa com "SQLite format 3".
 */
export function isSqlitePath(path: string): boolean {
  const p = path.trim()
  if (!/^(?:[A-Za-z]:[\\/]|\\\\|\/)/.test(p)) return false
  if (/[\0\r\n]/.test(p)) return false
  const ext = /\.([A-Za-z0-9]+)$/.exec(p)?.[1]?.toLowerCase() ?? ''
  return SQLITE_EXTENSIONS.includes(ext)
}

export function normalizeConnection(raw: unknown): SqlConnection | null {
  if (!isRecord(raw)) return null
  const engine: SqlEngine = SQL_ENGINES.includes(raw.engine as SqlEngine)
    ? (raw.engine as SqlEngine)
    : 'mysql'
  const env: SqlEnv = SQL_ENVS.includes(raw.env as SqlEnv) ? (raw.env as SqlEnv) : 'dev'
  const file = isFileEngine(engine)
  const host = file ? '' : str(raw.host, 255)
  const id = str(raw.id, 60)
  const database = str(raw.database, file ? 1000 : 120)
  if (!id || (file ? !isSqlitePath(database) : !host)) return null
  const port = Number(raw.port)
  const masks = (Array.isArray(raw.masks) ? raw.masks : DEFAULT_MASKS)
    .filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
    .map((m) => m.trim().toLowerCase().slice(0, 60))
    .slice(0, 40)
  return {
    id,
    project: str(raw.project, 80) || (file ? databaseLabel({ engine, database }) : host),
    env,
    engine,
    host,
    port: file ? 0 : Number.isInteger(port) && port > 0 && port < 65536 ? port : DEFAULT_PORT[engine],
    user: file ? '' : str(raw.user, 120),
    database,
    ssl: file ? false : raw.ssl === true,
    sslVerify: file ? true : raw.sslVerify !== false,
    sslCa: file ? '' : str(raw.sslCa, 400),
    previewWrites:
      typeof raw.previewWrites === 'boolean' ? raw.previewWrites : defaultsFor(env).previewWrites,
    agent: raw.agent === 'none' || raw.agent === 'schema' || raw.agent === 'write' ? raw.agent : 'read',
    masks: [...new Set(masks)],
    lockByDefault:
      typeof raw.lockByDefault === 'boolean' ? raw.lockByDefault : defaultsFor(env).lockByDefault,
    hasPassword: raw.hasPassword === true,
  }
}

/**
 * Conexão para fora deste computador só com SSL e certificado conferido:
 * sem isso, senha e dados passam abertos (ou para quem se fizer passar pelo banco).
 */
export function transportProblem(
  c: Pick<SqlConnection, 'host' | 'ssl' | 'sslVerify'> & { engine?: SqlEngine },
): string | null {
  // SQLite é um arquivo deste computador: nada passa pela rede.
  if (c.engine && isFileEngine(c.engine)) return null
  if (isLoopbackHost(c.host)) return null
  if (!c.ssl) return 'Conexões fora deste computador precisam de SSL: ligue "Usar SSL".'
  if (!c.sslVerify)
    return 'Conexões fora deste computador precisam conferir o certificado. Se o banco usa um certificado da empresa, aponte o arquivo em "Certificado da empresa".'
  return null
}

export const connectionLabel = (c: Pick<SqlConnection, 'project' | 'env'>): string =>
  `${c.project} · ${ENV_LABEL[c.env]}`

/**
 * String de conexão copiada de algum lugar → campos do formulário.
 * Aceita mysql://, mariadb://, postgres://, postgresql:// e o prefixo jdbc:.
 */
export function parseConnectionUrl(
  text: string,
): (Partial<SqlConnectionInput> & { engine: SqlEngine }) | null {
  const raw = text.trim().replace(/^jdbc:/i, '')
  const m = /^(mysql|mariadb|postgres|postgresql):\/\//i.exec(raw)
  if (!m) return null
  let url: URL
  try {
    // O URL do navegador não entende esquemas desconhecidos com host: troca por http.
    url = new URL(raw.replace(/^[a-z]+:\/\//i, 'http://'))
  } catch {
    return null
  }
  const engine: SqlEngine = /^postgres/i.test(m[1]) ? 'postgres' : 'mysql'
  const params = url.searchParams
  const sslParam = (params.get('sslmode') ?? params.get('ssl') ?? params.get('useSSL') ?? '').toLowerCase()
  return {
    engine,
    host: decodeURIComponent(url.hostname),
    port: url.port ? Number(url.port) : DEFAULT_PORT[engine],
    user: decodeURIComponent(url.username),
    password: url.password ? decodeURIComponent(url.password) : null,
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
    ssl: ['require', 'verify-ca', 'verify-full', 'true', '1', 'required'].includes(sslParam),
  }
}

// ---------------------------------------------------------------- leitura do SQL

interface Lexed {
  /** Comandos como foram escritos (sem o ";" final). */
  statements: string[]
  /** Os mesmos comandos sem comentários, com textos e nomes entre aspas trocados por marcadores. */
  code: string[]
  /**
   * Como `code`, mas com o nome que estava entre aspas ("pg_read_file", `sleep`) no lugar
   * do marcador: é onde se procura função perigosa chamada com o nome entre aspas.
   */
  loose: string[]
  /** Comentário executável do MySQL (/*! … *\/): o servidor roda o que está dentro. */
  executableComment: boolean
  /** Nome com escape Unicode do PostgreSQL (U&"…"): esconde o nome real. */
  unicodeIdent: boolean
}

/** Separa os comandos e limpa comentários e textos, respeitando aspas e $$ do PostgreSQL. */
export function lexSql(sql: string, engine: SqlEngine = 'mysql'): Lexed {
  const statements: string[] = []
  const code: string[] = []
  const loose: string[] = []
  let executableComment = false
  let unicodeIdent = false
  let start = 0
  let clean = ''
  let looseClean = ''
  /** Escreve nas duas versões; `l` é o que vai na versão com os nomes entre aspas abertos. */
  const emit = (c: string, l: string = c) => {
    clean += c
    looseClean += l
  }
  const flush = (end: number) => {
    const text = sql.slice(start, end).trim()
    if (text) {
      statements.push(text)
      code.push(clean.replace(/\s+/g, ' ').trim())
      loose.push(looseClean.replace(/\s+/g, ' ').trim())
    }
    clean = ''
    looseClean = ''
  }
  let i = 0
  while (i < sql.length) {
    const ch = sql[i]
    const next = sql[i + 1]
    if (ch === '-' && next === '-') {
      while (i < sql.length && sql[i] !== '\n') i++
      emit(' ')
      continue
    }
    if (ch === '#' && engine === 'mysql') {
      while (i < sql.length && sql[i] !== '\n') i++
      emit(' ')
      continue
    }
    if (ch === '/' && next === '*') {
      if (sql[i + 2] === '!' || sql[i + 2] === '+') executableComment ||= sql[i + 2] === '!'
      const end = sql.indexOf('*/', i + 2)
      i = end < 0 ? sql.length : end + 2
      emit(' ')
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      if (ch === '"' && sql[i - 1] === '&' && /[uU]/.test(sql[i - 2] ?? '')) unicodeIdent = true
      let j = i + 1
      while (j < sql.length) {
        // Barra invertida escapa no MySQL; no PostgreSQL só em E'…'; no SQLite nunca.
        const escapes = engine === 'mysql' || (engine === 'postgres' && /[eE]/.test(sql[i - 1] ?? ''))
        if (sql[j] === '\\' && ch === "'" && escapes) {
          j += 2
          continue
        }
        if (sql[j] === ch) {
          if (sql[j + 1] === ch) {
            j += 2
            continue
          }
          break
        }
        j++
      }
      if (ch === "'") emit(" '' ")
      else {
        // O nome entre aspas, só com letras, números, _ e ponto: basta para achar a função.
        const name = sql
          .slice(i + 1, j)
          .replace(/[^\w.$]/g, '')
          .toLowerCase()
        emit(' _ident_ ', ` ${name || '_ident_'}`)
      }
      i = j + 1
      continue
    }
    // SQLite: [nome] é um nome entre colchetes.
    if (ch === '[' && engine === 'sqlite') {
      const end = sql.indexOf(']', i + 1)
      const name = sql
        .slice(i + 1, end < 0 ? sql.length : end)
        .replace(/[^\w.$]/g, '')
        .toLowerCase()
      emit(' _ident_ ', ` ${name || '_ident_'}`)
      i = end < 0 ? sql.length : end + 1
      continue
    }
    // $$ … $$ é texto só no PostgreSQL (no SQLite, $nome é um parâmetro).
    if (ch === '$' && engine !== 'sqlite') {
      const tag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i))
      if (tag) {
        const end = sql.indexOf(tag[0], i + tag[0].length)
        i = end < 0 ? sql.length : end + tag[0].length
        emit(" '' ")
        continue
      }
    }
    if (ch === ';') {
      flush(i)
      i++
      start = i
      continue
    }
    emit(ch)
    i++
  }
  flush(sql.length)
  return { statements, code, loose, executableComment, unicodeIdent }
}

const READ_START = new Set(['SELECT', 'WITH', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN', 'VALUES', 'TABLE'])
/**
 * Palavras que, dentro de um comando que começa como leitura, indicam escrita:
 * CTE que altera dados (PostgreSQL), SELECT … INTO e DDL. Nomes entre aspas já
 * viraram marcadores, então uma coluna `update` escrita entre aspas não conta.
 */
const WRITE_WORDS = [
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'UPSERT',
  'INTO',
  'DROP',
  'ALTER',
  'TRUNCATE',
  'GRANT',
  'REVOKE',
]
/** Funções com efeito colateral ou que leem arquivos do servidor. */
const DANGEROUS_FUNCTIONS = [
  // PostgreSQL: arquivos e programas do servidor, outras sessões, configuração, rede.
  'pg_terminate_backend', 'pg_cancel_backend', 'pg_reload_conf', 'pg_rotate_logfile', 'pg_read_file',
  'pg_read_binary_file', 'pg_ls_', 'pg_stat_file', 'pg_file_', 'lo_', 'dblink', 'set_config',
  'pg_advisory_', 'pg_try_advisory_', 'nextval', 'setval', 'pg_switch_wal', 'pg_create_', 'pg_drop_',
  'pg_promote', 'pg_backup_', 'pg_start_backup', 'pg_stop_backup', 'pg_wal_replay_', 'pg_replication_',
  'pg_logical_', 'pg_notify', 'pg_stat_reset', 'pg_import_system_collations', 'query_to_xml',
  'cursor_to_xml', 'database_to_xml', 'schema_to_xml', 'table_to_xml',
  // extensões que fazem requisição de rede a partir do servidor (pgsql-http, pg_net)
  'http', 'net.http_', 'pg_net',
  // MySQL / MariaDB
  'load_file', 'get_lock', 'release_lock', 'release_all_locks', 'benchmark', 'sys_exec', 'sys_eval',
  'master_pos_wait', 'source_pos_wait', 'sleep',
  // SQLite: extensões nativas, ponteiros e funções de arquivo do terminal do SQLite
  'load_extension', 'fts3_tokenizer', 'readfile', 'writefile',
] // prettier-ignore

/** Primeira função perigosa chamada no comando (já limpo), ou null. */
export function dangerousCall(code: string): string | null {
  const lower = code.toLowerCase()
  for (const fn of DANGEROUS_FUNCTIONS) {
    const name = fn.replace(/[.$]/g, '\\$&')
    if (new RegExp(`(?<![\\w$])${name}[\\w$]*\\s*\\(`).test(lower)) return fn.replace(/_$/, '…')
  }
  return null
}

export type StatementCheck = { read: true } | { read: false; reason: string }

/** Um comando (já limpo por `lexSql`) é só leitura? Na dúvida, não é. */
export function checkStatement(code: string): StatementCheck {
  const upper = code.toUpperCase()
  const first = /^\(*\s*([A-Z]+)/.exec(upper)?.[1] ?? ''
  if (!READ_START.has(first))
    return { read: false, reason: `"${first || code.slice(0, 20)}" não é uma leitura` }
  for (const word of first === 'SHOW' ? [] : [...WRITE_WORDS, 'CREATE']) {
    if (new RegExp(`\\b${word}\\b`).test(upper)) return { read: false, reason: `contém ${word}` }
  }
  if (/\bREPLACE\s+INTO\b/.test(upper)) return { read: false, reason: 'contém REPLACE INTO' }
  if (
    /\bFOR\s+(UPDATE|SHARE|NO\s+KEY\s+UPDATE|KEY\s+SHARE)\b/.test(upper) ||
    /\bLOCK\s+IN\s+SHARE\s+MODE\b/.test(upper)
  )
    return { read: false, reason: 'trava linhas (FOR UPDATE/SHARE)' }
  if (/\bSET\b/.test(upper) && first !== 'SHOW') return { read: false, reason: 'contém SET' }
  const fn = dangerousCall(code)
  if (fn) return { read: false, reason: `usa a função ${fn}` }
  return { read: true }
}

export interface SqlCheck {
  statements: string[]
  /** Todos os comandos são só leitura. */
  readOnly: boolean
  /** Por que não é só leitura (o primeiro motivo). */
  reason: string | null
}

export function checkSql(sql: string, engine: SqlEngine = 'mysql'): SqlCheck {
  const lexed = lexSql(sql, engine)
  if (lexed.statements.length === 0) return { statements: [], readOnly: true, reason: null }
  if (lexed.executableComment)
    return {
      statements: lexed.statements,
      readOnly: false,
      reason: 'tem comentário executável do MySQL (/*! … */)',
    }
  if (lexed.unicodeIdent)
    return { statements: lexed.statements, readOnly: false, reason: 'usa nome com escape Unicode (U&"…")' }
  for (const [i, c] of lexed.code.entries()) {
    const r = checkStatement(c)
    if (!r.read) return { statements: lexed.statements, readOnly: false, reason: r.reason }
    // Função com o nome entre aspas ("pg_read_file"(…)) também conta.
    const fn = dangerousCall(lexed.loose[i] ?? '')
    if (fn) return { statements: lexed.statements, readOnly: false, reason: `usa a função ${fn}` }
  }
  return { statements: lexed.statements, readOnly: true, reason: null }
}

/** Um comando de leitura que dá para embrulhar com LIMIT (SELECT, WITH, VALUES, TABLE). */
export function canWrapWithLimit(statement: string, engine: SqlEngine = 'mysql'): boolean {
  const code = lexSql(statement, engine).code[0] ?? ''
  return /^\(*\s*(SELECT|WITH|VALUES|TABLE)\b/i.test(code)
}

// ---------------------------------------------------------------- dados

export function globToRegExp(pattern: string): RegExp {
  const escaped = pattern
    .toLowerCase()
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
  return new RegExp(`^${escaped}$`)
}

/** Índices das colunas cujo nome casa com algum padrão de "ocultar". */
export function maskedColumns(columns: SqlColumnInfo[], patterns: string[]): number[] {
  const res = patterns.map(globToRegExp)
  return columns
    .map((c, i) => (res.some((re) => re.test(c.name.toLowerCase())) ? i : -1))
    .filter((i) => i >= 0)
}

export const MASK = '•••'

export function maskResult(result: SqlResult, patterns: string[]): { result: SqlResult; masked: string[] } {
  const idx = maskedColumns(result.columns, patterns)
  if (idx.length === 0) return { result, masked: [] }
  const set = new Set(idx)
  return {
    result: {
      ...result,
      rows: result.rows.map((r) => r.map((v, i) => (set.has(i) && v !== null ? MASK : v))),
    },
    masked: idx.map((i) => result.columns[i].name),
  }
}

// ---------------------------------------------------------------- valores sensíveis

const digits = (s: string): string => s.replace(/\D/g, '')

/** CPF com dígitos verificadores certos (11 dígitos, não todos iguais). */
export function isCpf(value: string): boolean {
  const d = digits(value)
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false
  const dv = (len: number) => {
    let sum = 0
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i)
    const r = (sum * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
}

/** CNPJ com dígitos verificadores certos. */
export function isCnpj(value: string): boolean {
  const d = digits(value)
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false
  const dv = (len: number) => {
    const w = len === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const sum = w.reduce((acc, wi, i) => acc + wi * Number(d[i]), 0)
    const r = sum % 11
    return r < 2 ? 0 : 11 - r
  }
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13])
}

const VALUE_PATTERNS: { kind: string; re: RegExp; check?: (m: string) => boolean }[] = [
  { kind: 'e-mail', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g },
  // Formatados: mascarados sempre. Só números: só se os dígitos verificadores batem (não pega ids).
  { kind: 'CNPJ', re: /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g },
  { kind: 'CPF', re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g },
  { kind: 'CNPJ', re: /(?<![\w.-])\d{14}(?![\w-])/g, check: isCnpj },
  { kind: 'CPF', re: /(?<![\w.-])\d{11}(?![\w-])/g, check: isCpf },
  { kind: 'telefone', re: /(?:\+55\s?)?\(?\b\d{2}\)?[\s-]?9?\d{4}-\d{4}\b/g },
]

/**
 * Esconde valores com cara de dado pessoal em qualquer coluna (e-mail, CPF,
 * CNPJ, telefone), para o caso de estarem numa coluna "observacao" que o
 * nome não denuncia. Só o trecho é trocado: "ligar 11 91234-5678" vira "ligar •••".
 */
export function maskSensitiveValues(result: SqlResult): { result: SqlResult; count: number } {
  let count = 0
  const rows = result.rows.map((r) =>
    r.map((v) => {
      if (typeof v !== 'string' || v === MASK || v.length < 8) return v
      let out = v
      for (const p of VALUE_PATTERNS) {
        out = out.replace(p.re, (m) => {
          if (p.check && !p.check(m)) return m
          count++
          return MASK
        })
      }
      return out
    }),
  )
  return { result: count ? { ...result, rows } : result, count }
}

// ---------------------------------------------------------------- alterações

const NON_TX_PG =
  /^(VACUUM|CREATE\s+DATABASE|DROP\s+DATABASE|ALTER\s+SYSTEM|CREATE\s+(UNIQUE\s+)?INDEX\s+CONCURRENTLY|DROP\s+INDEX\s+CONCURRENTLY|REINDEX\s+.*CONCURRENTLY|CREATE\s+TABLESPACE|DROP\s+TABLESPACE)\b/

/**
 * Comando que não dá para desfazer numa transação: no MySQL, qualquer mudança
 * de estrutura grava na hora (commit implícito); no PostgreSQL, alguns poucos.
 */
export function cannotPreview(statement: string, engine: SqlEngine): boolean {
  const code = (lexSql(statement, engine).code[0] ?? '').toUpperCase()
  if (engine === 'postgres') return NON_TX_PG.test(code)
  // SQLite: quase tudo (inclusive CREATE/ALTER/DROP) é desfeito pela transação.
  if (engine === 'sqlite')
    return /^(VACUUM|ATTACH|DETACH|BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE|PRAGMA)\b/.test(code)
  return /^(CREATE|ALTER|DROP|TRUNCATE|RENAME|GRANT|REVOKE|LOCK|UNLOCK|FLUSH|OPTIMIZE|ANALYZE|REPAIR|INSTALL|UNINSTALL|CALL|LOAD|SET\s+PASSWORD|START|BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/.test(
    code,
  )
}

/**
 * SQLite: comando que este app nunca roda, nem com o cadeado aberto. ATTACH e
 * VACUUM INTO abrem ou criam outro arquivo no disco; transações são do app
 * (cadeado e prévia). O banco também recusa (autorizador do SQLite).
 */
export function sqliteForbidden(sql: string): string | null {
  const lexed = lexSql(sql, 'sqlite')
  for (const [i, raw] of lexed.code.entries()) {
    const code = raw.toUpperCase()
    if (/^(ATTACH|DETACH)\b/.test(code)) return 'ATTACH/DETACH abre outro arquivo: não é permitido aqui'
    if (/^VACUUM\b.*\bINTO\b/.test(code)) return 'VACUUM INTO grava outro arquivo: não é permitido aqui'
    if (/^(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/.test(code))
      return 'as transações ficam com o app (cadeado e prévia): rode o comando sem BEGIN/COMMIT'
    const fn = dangerousCall(lexed.loose[i] ?? raw)
    if (fn && /^(load_extension|fts3_tokenizer|readfile|writefile)/.test(fn)) return `usa a função ${fn}`
  }
  return null
}

/** UPDATE ou DELETE sem WHERE: altera a tabela inteira. */
export function withoutWhere(statement: string, engine: SqlEngine): boolean {
  const code = (lexSql(statement, engine).code[0] ?? '').toUpperCase()
  return /^(UPDATE|DELETE)\b/.test(code) && !/\bWHERE\b/.test(code)
}

/** Quanto tempo uma alteração em prévia segura as linhas antes de desfazer sozinha. */
export const PREVIEW_HOLD_MS: Record<SqlEnv, number> = {
  local: 5 * 60_000,
  dev: 3 * 60_000,
  staging: 2 * 60_000,
  prod: 60_000,
}

/** Aba destravada de homologação/produção volta a trancar depois deste tempo parada. */
export const RELOCK_IDLE_MS = 10 * 60_000

// ---------------------------------------------------------------- histórico

export type HistoryWho = 'voce' | 'agente'
export type HistoryKind = 'leitura' | 'alteracao' | 'estrutura' | 'pergunta' | 'conexao' | 'cadeado'
export type HistoryOutcome =
  'ok' | 'erro' | 'recusada' | 'cancelada' | 'pendente' | 'confirmada' | 'desfeita' | 'expirou'

export interface SqlHistoryEntry {
  id: string
  at: number
  connId: string
  /** "Projeto · ambiente", gravado na hora (a conexão pode ser apagada depois). */
  connLabel: string
  env: SqlEnv
  engine: SqlEngine
  database: string
  who: HistoryWho
  kind: HistoryKind
  /** SQL rodado (senhas em comandos como IDENTIFIED BY saem como •••). */
  sql: string | null
  /** Texto curto: a pergunta ao agente, "cadeado aberto", "conexão editada". */
  note: string | null
  outcome: HistoryOutcome
  /** Linhas devolvidas (leitura) ou afetadas (alteração). */
  rows: number | null
  ms: number | null
  error: string | null
}

export const HISTORY_LIMIT = 5000

/** Tira senhas que aparecem no próprio SQL antes de guardar. */
export function scrubSql(sql: string): string {
  return sql
    .replace(/(IDENTIFIED\s+(?:WITH\s+\S+\s+)?(?:BY|AS)\s+)('(?:[^'\\]|\\.|'')*'|"[^"]*")/gi, `$1'${MASK}'`)
    .replace(/(\bPASSWORD\s*(?:=|\()?\s*)('(?:[^'\\]|\\.|'')*'|"[^"]*")/gi, `$1'${MASK}'`)
    .slice(0, 20_000)
}

/**
 * Texto que começa com = + - @ vira fórmula ao abrir no Excel ("injeção de
 * CSV"). Um apóstrofo na frente faz o Excel tratar como texto. Números
 * negativos ("-12,5") ficam como estão.
 */
export function neutralizeFormula(s: string): string {
  return /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? `'${s}` : s
}

const csvCell = (v: SqlCell): string => {
  if (v === null) return ''
  const s = typeof v === 'string' ? neutralizeFormula(v) : String(v)
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** CSV com ";" (abre direto no Excel em português). */
export function toCsv(result: Pick<SqlResult, 'columns' | 'rows'>): string {
  const lines = [result.columns.map((c) => csvCell(c.name)).join(';')]
  for (const r of result.rows) lines.push(r.map(csvCell).join(';'))
  return '﻿' + lines.join('\r\n')
}

/** Modelo do agente SQL quando o .env não define OPENROUTER_SQL_MODEL. */
export const DEFAULT_SQL_MODEL = 'anthropic/claude-sonnet-5.5'

export interface SqlAgentStatus {
  hasKey: boolean
  model: string
  /** O modelo veio de OPENROUTER_SQL_MODEL. */
  fromEnv: boolean
}
