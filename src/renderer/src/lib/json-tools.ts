/**
 * Ferramentas de JSON (vindas do Visualizador de JSON): parse tolerante,
 * transformações, estatísticas, geração de tipos e diff estrutural.
 * Tudo puro, sem DOM.
 */

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json }

export type ParseResult = { ok: true; data: Json; tolerant: boolean } | { ok: false; error: string }

/** JSON.parse que também aceita "JSON de JavaScript": aspas simples, chaves sem aspas, comentários, vírgula sobrando. */
export function parseJsonLoose(raw: string): ParseResult {
  if (!raw.trim()) return { ok: false, error: 'Vazio' }
  try {
    return { ok: true, data: JSON.parse(raw) as Json, tolerant: false }
  } catch (strictErr) {
    try {
      return { ok: true, data: JSON.parse(normalizeJsonLike(raw)) as Json, tolerant: true }
    } catch {
      return { ok: false, error: (strictErr as Error).message }
    }
  }
}

export function normalizeJsonLike(src: string): string {
  const s = String(src)
  // Pedaços num array (juntar no fim): somar texto e buscar a vírgula final no texto inteiro era quadrático.
  const out: string[] = []
  const dropTrailingComma = () => {
    let k = out.length - 1
    while (k >= 0 && /^\s*$/.test(out[k])) k--
    if (k >= 0 && out[k] === ',') out.splice(k, 1)
  }
  let i = 0
  const n = s.length
  const stack: string[] = []
  let expectingKey = false

  while (i < n) {
    const c = s[i]
    const next = s[i + 1]
    if (c === '/' && next === '/') {
      i += 2
      while (i < n && s[i] !== '\n') i++
      continue
    }
    if (c === '/' && next === '*') {
      i += 2
      while (i < n && !(s[i] === '*' && s[i + 1] === '/')) i++
      i += 2
      continue
    }
    if (c === '"') {
      out.push('"')
      i++
      while (i < n) {
        if (s[i] === '\\') {
          out.push(s[i] + (s[i + 1] ?? ''))
          i += 2
          continue
        }
        if (s[i] === '"') {
          out.push('"')
          i++
          break
        }
        out.push(s[i])
        i++
      }
      expectingKey = false
      continue
    }
    if (c === "'") {
      out.push('"')
      i++
      while (i < n) {
        if (s[i] === '\\') {
          const esc = s[i + 1]
          if (esc === "'") {
            out.push("'")
            i += 2
            continue
          }
          out.push('\\' + (esc ?? ''))
          i += 2
          continue
        }
        if (s[i] === '"') {
          out.push('\\"')
          i++
          continue
        }
        if (s[i] === "'") {
          out.push('"')
          i++
          break
        }
        out.push(s[i])
        i++
      }
      expectingKey = false
      continue
    }
    if (c === '{') {
      out.push(c)
      i++
      stack.push('{')
      expectingKey = true
      continue
    }
    if (c === '[') {
      out.push(c)
      i++
      stack.push('[')
      expectingKey = false
      continue
    }
    if (c === '}' || c === ']') {
      dropTrailingComma()
      out.push(c)
      i++
      stack.pop()
      expectingKey = false
      continue
    }
    if (c === ',') {
      out.push(c)
      i++
      expectingKey = stack[stack.length - 1] === '{'
      continue
    }
    if (c === ':') {
      out.push(c)
      i++
      expectingKey = false
      continue
    }
    if (/\s/.test(c)) {
      out.push(c)
      i++
      continue
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i
      while (j < n && /[\w$]/.test(s[j])) j++
      const token = s.slice(i, j)
      let k = j
      while (k < n && /\s/.test(s[k])) k++
      if (expectingKey && s[k] === ':') out.push(`"${token}"`)
      else if (token === 'undefined' || token === 'NaN' || token === 'Infinity') out.push('null')
      else out.push(token)
      i = j
      continue
    }
    if (c === '-' && s.slice(i, i + 9) === '-Infinity') {
      out.push('null')
      i += 9
      continue
    }
    out.push(c)
    i++
  }
  return out.join('')
}

export type JsonType = 'object' | 'array' | 'string' | 'number' | 'boolean' | 'null'

export function typeOf(v: unknown): JsonType {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v as JsonType
}

export function sortKeys(value: Json): Json {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce<Record<string, Json>>((acc, k) => {
        acc[k] = sortKeys(value[k])
        return acc
      }, {})
  }
  return value
}

export function removeNulls(value: Json): Json {
  if (Array.isArray(value)) return value.filter((v) => v !== null).map(removeNulls)
  if (value && typeof value === 'object') {
    const out: Record<string, Json> = {}
    for (const k of Object.keys(value)) if (value[k] !== null) out[k] = removeNulls(value[k])
    return out
  }
  return value
}

export function toYaml(value: Json, indent = 0): string {
  const pad = '  '.repeat(indent)
  if (value === null) return 'null'
  if (typeof value !== 'object') {
    if (typeof value === 'string' && (/[:#\n]/.test(value) || value.trim() !== value || value === ''))
      return JSON.stringify(value)
    return String(value)
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return value
      .map((item) =>
        item && typeof item === 'object'
          ? pad + '- ' + toYaml(item, indent + 1).trimStart()
          : pad + '- ' + toYaml(item, indent + 1),
      )
      .join('\n')
  }
  const keys = Object.keys(value)
  if (keys.length === 0) return '{}'
  return keys
    .map((k) => {
      const v = value[k]
      if (v && typeof v === 'object' && Object.keys(v).length > 0)
        return `${pad}${k}:\n${toYaml(v, indent + 1)}`
      return `${pad}${k}: ${toYaml(v, indent + 1)}`
    })
    .join('\n')
}

export function toCsv(data: Json): string {
  if (!Array.isArray(data)) throw new Error('CSV precisa de uma lista de objetos.')
  if (data.length === 0) return ''
  const rows = data.map((r) => (r && typeof r === 'object' && !Array.isArray(r) ? r : { valor: r }))
  const keys = [...new Set(rows.flatMap((o) => Object.keys(o)))]
  const cell = (v: Json | undefined): string => {
    if (v === null || v === undefined) return ''
    const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [keys.join(','), ...rows.map((row) => keys.map((k) => cell(row[k])).join(','))].join('\n')
}

export interface StructureStats {
  types: Record<JsonType, number>
  keyFrequency: Array<[string, number]>
  total: number
  depth: number
}

export function analyzeStructure(data: Json): StructureStats {
  const types: Record<JsonType, number> = { object: 0, array: 0, string: 0, number: 0, boolean: 0, null: 0 }
  const freq = new Map<string, number>()
  let total = 0
  let depth = 0
  const walk = (v: Json, d: number) => {
    total++
    depth = Math.max(depth, d)
    const t = typeOf(v)
    types[t]++
    if (t === 'object') {
      for (const [k, child] of Object.entries(v as Record<string, Json>)) {
        freq.set(k, (freq.get(k) ?? 0) + 1)
        walk(child, d + 1)
      }
    } else if (t === 'array') (v as Json[]).forEach((c) => walk(c, d + 1))
  }
  walk(data, 1)
  return { types, total, depth, keyFrequency: [...freq.entries()].sort((a, b) => b[1] - a[1]) }
}

// ---------- Inferência de formato (para TypeScript e JSON Schema) ----------

/** Formato inferido: um tipo primitivo, objeto (chaves → formato) ou lista. */
type Shape =
  | { kind: 'primitive'; types: Set<JsonType> }
  | { kind: 'object'; fields: Map<string, { shape: Shape; optional: boolean }> }
  | { kind: 'array'; item: Shape | null }
  | { kind: 'union'; options: Shape[] }

export function inferShape(value: Json): Shape {
  const t = typeOf(value)
  if (t === 'object') {
    const fields = new Map<string, { shape: Shape; optional: boolean }>()
    for (const [k, v] of Object.entries(value as Record<string, Json>))
      fields.set(k, { shape: inferShape(v), optional: false })
    return { kind: 'object', fields }
  }
  if (t === 'array') {
    const items = value as Json[]
    return { kind: 'array', item: items.length ? items.map(inferShape).reduce(mergeShapes) : null }
  }
  return { kind: 'primitive', types: new Set([t]) }
}

function mergeShapes(a: Shape, b: Shape): Shape {
  if (a.kind === 'primitive' && b.kind === 'primitive')
    return { kind: 'primitive', types: new Set([...a.types, ...b.types]) }
  if (a.kind === 'object' && b.kind === 'object') {
    const fields = new Map<string, { shape: Shape; optional: boolean }>()
    for (const key of new Set([...a.fields.keys(), ...b.fields.keys()])) {
      const fa = a.fields.get(key)
      const fb = b.fields.get(key)
      if (fa && fb)
        fields.set(key, { shape: mergeShapes(fa.shape, fb.shape), optional: fa.optional || fb.optional })
      else fields.set(key, { shape: (fa ?? fb)!.shape, optional: true })
    }
    return { kind: 'object', fields }
  }
  if (a.kind === 'array' && b.kind === 'array') {
    const item = a.item && b.item ? mergeShapes(a.item, b.item) : (a.item ?? b.item)
    return { kind: 'array', item }
  }
  const options = [...(a.kind === 'union' ? a.options : [a]), ...(b.kind === 'union' ? b.options : [b])]
  // Junta opções do mesmo tipo dentro da união.
  const merged: Shape[] = []
  for (const opt of options) {
    const same = merged.findIndex((m) => m.kind === opt.kind)
    if (same >= 0 && opt.kind !== 'union') merged[same] = mergeShapes(merged[same], opt)
    else merged.push(opt)
  }
  return merged.length === 1 ? merged[0] : { kind: 'union', options: merged }
}

const TS_PRIMITIVE: Record<JsonType, string> = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  null: 'null',
  object: 'object',
  array: 'unknown[]',
}

function shapeToTs(shape: Shape, indent: number): string {
  const pad = '  '.repeat(indent)
  switch (shape.kind) {
    case 'primitive':
      return [...shape.types].map((t) => TS_PRIMITIVE[t]).join(' | ')
    case 'array': {
      if (!shape.item) return 'unknown[]'
      const inner = shapeToTs(shape.item, indent)
      return /[|\n]/.test(inner) && shape.item.kind !== 'object' ? `(${inner})[]` : `${inner}[]`
    }
    case 'union':
      return shape.options.map((o) => shapeToTs(o, indent)).join(' | ')
    case 'object': {
      if (shape.fields.size === 0) return 'Record<string, unknown>'
      const lines = [...shape.fields].map(([key, f]) => {
        const safe = /^[A-Za-z_$][\w$]*$/.test(key) ? key : JSON.stringify(key)
        return `${pad}  ${safe}${f.optional ? '?' : ''}: ${shapeToTs(f.shape, indent + 1)}`
      })
      return `{\n${lines.join('\n')}\n${pad}}`
    }
  }
}

export function buildTypeScript(data: Json, name = 'Root'): string {
  const shape = inferShape(data)
  return shape.kind === 'object'
    ? `interface ${name} ${shapeToTs(shape, 0)}`
    : `type ${name} = ${shapeToTs(shape, 0)}`
}

type Schema = Record<string, unknown>

function shapeToSchema(shape: Shape): Schema {
  switch (shape.kind) {
    case 'primitive': {
      const types = [...shape.types].map((t) => (t === 'number' ? 'number' : t))
      return { type: types.length === 1 ? types[0] : types }
    }
    case 'array':
      return shape.item ? { type: 'array', items: shapeToSchema(shape.item) } : { type: 'array' }
    case 'union':
      return { anyOf: shape.options.map(shapeToSchema) }
    case 'object': {
      const properties: Record<string, Schema> = {}
      const required: string[] = []
      for (const [key, f] of shape.fields) {
        properties[key] = shapeToSchema(f.shape)
        if (!f.optional) required.push(key)
      }
      return required.length ? { type: 'object', properties, required } : { type: 'object', properties }
    }
  }
}

export function buildJsonSchema(data: Json): Schema {
  return { $schema: 'https://json-schema.org/draft/2020-12/schema', ...shapeToSchema(inferShape(data)) }
}

// ---------- Diff estrutural ----------

export interface JsonDiff {
  path: string
  kind: 'added' | 'removed' | 'changed'
  oldValue?: Json
  newValue?: Json
}

/** Compara dois valores JSON por chave (objetos) e por posição (listas). */
export function diffJson(a: Json, b: Json, path = ''): JsonDiff[] {
  const ta = typeOf(a)
  const tb = typeOf(b)
  if (ta !== tb) return [{ path, kind: 'changed', oldValue: a, newValue: b }]
  const diffs: JsonDiff[] = []
  if (ta === 'object') {
    const oa = a as Record<string, Json>
    const ob = b as Record<string, Json>
    for (const key of [...new Set([...Object.keys(oa), ...Object.keys(ob)])].sort()) {
      const child = path ? `${path}.${key}` : key
      const inA = Object.prototype.hasOwnProperty.call(oa, key)
      const inB = Object.prototype.hasOwnProperty.call(ob, key)
      if (inA && !inB) diffs.push({ path: child, kind: 'removed', oldValue: oa[key] })
      else if (!inA && inB) diffs.push({ path: child, kind: 'added', newValue: ob[key] })
      else diffs.push(...diffJson(oa[key], ob[key], child))
    }
  } else if (ta === 'array') {
    const la = a as Json[]
    const lb = b as Json[]
    for (let i = 0; i < Math.max(la.length, lb.length); i++) {
      const child = `${path}[${i}]`
      if (i >= la.length) diffs.push({ path: child, kind: 'added', newValue: lb[i] })
      else if (i >= lb.length) diffs.push({ path: child, kind: 'removed', oldValue: la[i] })
      else diffs.push(...diffJson(la[i], lb[i], child))
    }
  } else if (a !== b) {
    diffs.push({ path, kind: 'changed', oldValue: a, newValue: b })
  }
  return diffs
}

export function byteSize(text: string): number {
  return new TextEncoder().encode(text).length
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}
