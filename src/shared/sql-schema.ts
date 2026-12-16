import type { SchemaColumn, SchemaTable, SqlEngine } from './sql'

/** Índice de uma tabela. Índices de expressão aparecem sem colunas. */
export interface SchemaIndex {
  name: string
  columns: string[]
  unique: boolean
}

export interface SchemaTableFull extends SchemaTable {
  columns: SchemaColumn[]
  indexes: SchemaIndex[]
}

/** Retrato do banco inteiro: base do diagrama e da comparação entre ambientes. */
export interface SchemaSnapshot {
  engine: SqlEngine
  database: string
  tables: SchemaTableFull[]
  /** Havia mais tabelas que o limite: o retrato está incompleto. */
  truncated: boolean
}

/** Mais que isso não cabe num diagrama legível nem numa comparação útil. */
export const SNAPSHOT_MAX_TABLES = 400

// ---------------------------------------------------------------- diagrama (DBML)

/** Nome seguro dentro do DBML: aspas quando não for um identificador simples. */
const dbmlName = (name: string): string =>
  /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) ? name : `"${name.replace(/["\\\r\n]/g, '')}"`

/** Tipo sem espaços nem caracteres que quebram o DBML ("character varying(80)" -> "varchar(80)"). */
function dbmlType(type: string): string {
  const t = type
    .trim()
    .replace(/^character varying/i, 'varchar')
    .replace(/^timestamp(\(\d+\))? without time zone/i, 'timestamp$1')
    .replace(/^timestamp(\(\d+\))? with time zone/i, 'timestamptz$1')
    .replace(/^double precision/i, 'double')
  const clean = t
    .replace(/\s*([(),])\s*/g, '$1')
    .replace(/[^A-Za-z0-9_(),.]/g, '_')
    .replace(/_+/g, '_')
  return clean || 'any'
}

/**
 * Converte o retrato em DBML, o formato que a ferramenta Diagramas importa.
 * Só tabelas (visões não têm relações). As FKs viram `Ref`.
 */
export function schemaToDbml(snapshot: SchemaSnapshot): string {
  const tables = snapshot.tables.filter((t) => t.kind === 'table')
  const known = new Set(tables.map((t) => t.name))
  const out: string[] = []
  const refs: string[] = []
  for (const t of tables) {
    out.push(`Table ${dbmlName(t.name)} {`)
    for (const c of t.columns) {
      const attrs: string[] = []
      if (c.key === 'PK') attrs.push('pk')
      if (c.key === 'UQ') attrs.push('unique')
      if (!c.nullable && c.key !== 'PK') attrs.push('not null')
      out.push(`  ${dbmlName(c.name)} ${dbmlType(c.type)}${attrs.length ? ` [${attrs.join(', ')}]` : ''}`)
      if (c.ref) {
        const dot = c.ref.lastIndexOf('.')
        const refTable = c.ref.slice(0, dot)
        const refCol = c.ref.slice(dot + 1)
        if (dot > 0 && known.has(refTable))
          refs.push(
            `Ref: ${dbmlName(t.name)}.${dbmlName(c.name)} > ${dbmlName(refTable)}.${dbmlName(refCol)}`,
          )
      }
    }
    out.push('}', '')
  }
  return [...out, ...refs].join('\n').trim() + '\n'
}

// ---------------------------------------------------------------- comparação

export type SchemaChangeKind =
  | 'table-missing'
  | 'table-extra'
  | 'column-missing'
  | 'column-extra'
  | 'column-changed'
  | 'index-missing'
  | 'index-extra'
  | 'index-changed'

export interface SchemaChange {
  kind: SchemaChangeKind
  table: string
  /** Coluna ou índice. */
  name?: string
  /** O que mudou, em português: "tipo int → bigint". */
  detail?: string
}

export interface SchemaDiff {
  changes: SchemaChange[]
  /** Tabelas iguais nos dois lados. */
  same: number
}

const colSignature = (c: SchemaColumn): [string, string, string] => [
  c.type.toLowerCase(),
  c.nullable ? 'null' : 'not null',
  c.key,
]

/** Índice identificado pelas colunas (o nome muda entre ambientes sem importar). */
const indexKey = (i: SchemaIndex): string =>
  i.columns.length ? i.columns.join(',').toLowerCase() : `expr:${i.name.toLowerCase()}`

/**
 * O que falta ou sobra em `target` comparado com `base` (ex.: base = dev,
 * target = produção). "missing" = existe na base e não no alvo.
 */
export function diffSchemas(base: SchemaSnapshot, target: SchemaSnapshot): SchemaDiff {
  const changes: SchemaChange[] = []
  const byName = (s: SchemaSnapshot) => new Map(s.tables.map((t) => [t.name.toLowerCase(), t]))
  const a = byName(base)
  const b = byName(target)
  let same = 0

  for (const [key, ta] of a) {
    const tb = b.get(key)
    if (!tb) {
      changes.push({ kind: 'table-missing', table: ta.name })
      continue
    }
    const before = changes.length
    const colsA = new Map(ta.columns.map((c) => [c.name.toLowerCase(), c]))
    const colsB = new Map(tb.columns.map((c) => [c.name.toLowerCase(), c]))
    for (const [ck, ca] of colsA) {
      const cb = colsB.get(ck)
      if (!cb) {
        changes.push({ kind: 'column-missing', table: ta.name, name: ca.name, detail: ca.type })
        continue
      }
      const [ta1, na, ka] = colSignature(ca)
      const [tb1, nb, kb] = colSignature(cb)
      const what: string[] = []
      if (ta1 !== tb1) what.push(`tipo ${ca.type} → ${cb.type}`)
      if (na !== nb) what.push(na === 'null' ? 'passou a ser obrigatória' : 'deixou de ser obrigatória')
      if (ka !== kb) what.push(`chave ${ka || 'nenhuma'} → ${kb || 'nenhuma'}`)
      if (what.length)
        changes.push({ kind: 'column-changed', table: ta.name, name: ca.name, detail: what.join(', ') })
    }
    for (const [ck, cb] of colsB)
      if (!colsA.has(ck))
        changes.push({ kind: 'column-extra', table: ta.name, name: cb.name, detail: cb.type })

    const idxA = new Map(ta.indexes.map((i) => [indexKey(i), i]))
    const idxB = new Map(tb.indexes.map((i) => [indexKey(i), i]))
    for (const [ik, ia] of idxA) {
      const ib = idxB.get(ik)
      const label = ia.columns.length ? `(${ia.columns.join(', ')})` : ia.name
      if (!ib) changes.push({ kind: 'index-missing', table: ta.name, name: ia.name, detail: label })
      else if (ia.unique !== ib.unique)
        changes.push({
          kind: 'index-changed',
          table: ta.name,
          name: ia.name,
          detail: `${label} ${ia.unique ? 'deixou de ser único' : 'passou a ser único'}`,
        })
    }
    for (const [ik, ib] of idxB)
      if (!idxA.has(ik))
        changes.push({
          kind: 'index-extra',
          table: ta.name,
          name: ib.name,
          detail: ib.columns.length ? `(${ib.columns.join(', ')})` : ib.name,
        })
    if (changes.length === before) same++
  }
  for (const [key, tb] of b) if (!a.has(key)) changes.push({ kind: 'table-extra', table: tb.name })
  return { changes, same }
}

/** Texto curto de cada tipo de diferença, do ponto de vista do alvo. */
export const CHANGE_LABEL: Record<SchemaChangeKind, string> = {
  'table-missing': 'Tabela faltando',
  'table-extra': 'Tabela a mais',
  'column-missing': 'Coluna faltando',
  'column-extra': 'Coluna a mais',
  'column-changed': 'Coluna diferente',
  'index-missing': 'Índice faltando',
  'index-extra': 'Índice a mais',
  'index-changed': 'Índice diferente',
}
