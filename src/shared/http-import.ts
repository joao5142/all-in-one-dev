import { load as loadYaml, JSON_SCHEMA } from 'js-yaml'
import { HTTP_METHODS, type HttpMethod, type HttpRequest } from './http'

/**
 * Importar requisições de fora (cURL colado, especificação OpenAPI, coleção do
 * Postman) para o formato .http do app. Credenciais nunca entram no arquivo:
 * cabeçalhos e parâmetros com cara de segredo viram variáveis ({{token}}), e o
 * valor de verdade vai para o .env (ambiente com "env:NOME").
 */

export type ImportedRequest = Pick<HttpRequest, 'name' | 'method' | 'url' | 'headers' | 'body'>

export interface ImportResult {
  kind: 'curl' | 'openapi' | 'postman'
  /** Nome sugerido para o arquivo (título da API ou da coleção). */
  title: string
  requests: ImportedRequest[]
  /** Variáveis usadas ({{baseUrl}}, {{token}}…), para criar no ambiente. */
  variables: string[]
  /** Segredos que estavam no texto e foram trocados por variável. */
  removedSecrets: string[]
  /** Base da API, quando a especificação diz (vira {{baseUrl}}). */
  baseUrl: string | null
}

/** Limites para um arquivo colado não travar a tela. */
const MAX_INPUT = 5_000_000
const MAX_REQUESTS = 500

const METHODS = new Set<string>(HTTP_METHODS)
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

// ---------------------------------------------------------------- segredos

const SECRET_HEADER =
  /^(authorization|proxy-authorization|cookie|x-api-key|api-key|apikey|x-auth-token|x-access-token|x-csrf-token|private-token|x-amz-security-token)$/i
const SECRET_PARAM =
  /^(token|access_token|refresh_token|id_token|api_key|apikey|key|secret|client_secret|password|senha|signature|sig|auth)$/i

/** Nome de variável a partir do cabeçalho ("X-Api-Key" -> "apiKey"). */
function varFor(name: string): string {
  const lower = name.toLowerCase()
  if (lower === 'authorization' || lower === 'proxy-authorization') return 'token'
  if (lower === 'cookie') return 'cookie'
  const parts = lower
    .replace(/^x-/, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
  return parts.map((p, i) => (i === 0 ? p : p[0].toUpperCase() + p.slice(1))).join('') || 'segredo'
}

const isVariable = (v: string): boolean => /^\s*\{\{[\w.-]+\}\}\s*$/.test(v)

/** Troca valores de cabeçalhos e parâmetros secretos por {{variável}}. */
function scrub(req: ImportedRequest, removed: Set<string>): ImportedRequest {
  const headers = req.headers.map(([k, v]): [string, string] => {
    if (!SECRET_HEADER.test(k) || isVariable(v) || /\{\{[\w.-]+\}\}/.test(v)) return [k, v]
    removed.add(k)
    const scheme = /^(Bearer|Basic|Token|Digest|ApiKey)\s+/i.exec(v)
    const name = varFor(k)
    if (scheme) return [k, `${scheme[1]} {{${scheme[1].toLowerCase() === 'basic' ? 'basicAuth' : name}}}`]
    return [k, `{{${name}}}`]
  })
  let url = req.url
  const q = url.indexOf('?')
  if (q >= 0) {
    const query = url
      .slice(q + 1)
      .split('&')
      .map((pair) => {
        const eq = pair.indexOf('=')
        const key = eq >= 0 ? pair.slice(0, eq) : pair
        const value = eq >= 0 ? pair.slice(eq + 1) : ''
        let name = key
        try {
          name = decodeURIComponent(key)
        } catch {
          /* fica como está */
        }
        if (!SECRET_PARAM.test(name) || !value || /\{\{[\w.-]+\}\}/.test(value)) return pair
        removed.add(name)
        return `${key}={{${name.replace(/[^\w.-]/g, '_')}}}`
      })
    url = `${url.slice(0, q)}?${query.join('&')}`
  }
  return { ...req, url, headers, body: scrubBody(req.body, removed) }
}

/** Corpo JSON com "password", "token"… preenchidos: o valor vira {{chave}}. */
function scrubBody(body: string, removed: Set<string>): string {
  if (!/^\s*[[{]/.test(body)) return body
  let data: unknown
  try {
    data = JSON.parse(body)
  } catch {
    return body
  }
  let changed = false
  const walk = (v: unknown, depth: number): unknown => {
    if (depth > 8) return v
    if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1))
    if (!isRecord(v)) return v
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => {
        if (SECRET_PARAM.test(k) && typeof x === 'string' && x && !/\{\{[\w.-]+\}\}/.test(x)) {
          removed.add(k)
          changed = true
          return [k, `{{${k.replace(/[^\w.-]/g, '_')}}}`]
        }
        return [k, walk(x, depth + 1)]
      }),
    )
  }
  const out = walk(data, 0)
  return changed ? JSON.stringify(out, null, 2) : body
}

const variablesOf = (reqs: ImportedRequest[]): string[] => {
  const set = new Set<string>()
  const scan = (t: string) => {
    for (const m of t.matchAll(/\{\{([\w.-]+)\}\}/g)) set.add(m[1])
  }
  for (const r of reqs) {
    scan(r.url)
    scan(r.body)
    for (const [k, v] of r.headers) scan(`${k} ${v}`)
  }
  return [...set].sort()
}

// ---------------------------------------------------------------- cURL

/** Divide o comando como um shell faria: aspas simples, duplas, \ e quebras com \. */
export function shellWords(text: string): string[] {
  const out: string[] = []
  let cur = ''
  let has = false
  let i = 0
  const s = text.replace(/\\\r?\n/g, ' ').replace(/\^\r?\n/g, ' ')
  while (i < s.length) {
    const c = s[i]
    if (/\s/.test(c)) {
      if (has) out.push(cur)
      cur = ''
      has = false
      i++
    } else if (c === "'") {
      const end = s.indexOf("'", i + 1)
      cur += s.slice(i + 1, end < 0 ? s.length : end)
      has = true
      i = end < 0 ? s.length : end + 1
    } else if (c === '"') {
      i++
      while (i < s.length && s[i] !== '"') {
        if (s[i] === '\\' && i + 1 < s.length && '"\\$`'.includes(s[i + 1])) i++
        cur += s[i++]
      }
      i++
      has = true
    } else if (c === '$' && s[i + 1] === "'") {
      // $'...' com escapes \n \t \' do bash
      const end = s.indexOf("'", i + 2)
      cur += s
        .slice(i + 2, end < 0 ? s.length : end)
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\'/g, "'")
      has = true
      i = end < 0 ? s.length : end + 1
    } else if (c === '\\' && i + 1 < s.length) {
      cur += s[i + 1]
      has = true
      i += 2
    } else {
      cur += c
      has = true
      i++
    }
  }
  if (has) out.push(cur)
  return out
}

/** Um ou mais comandos curl (um por "curl …") viram requisições. */
export function parseCurl(text: string): ImportedRequest[] {
  const words = shellWords(text)
  const out: ImportedRequest[] = []
  let i = 0
  while (i < words.length) {
    if (!/^curl(\.exe)?$/i.test(words[i])) {
      i++
      continue
    }
    i++
    let method: string | null = null
    let url = ''
    const headers: Array<[string, string]> = []
    const data: string[] = []
    let get = false
    const next = (): string => words[++i] ?? ''
    for (; i < words.length && !/^curl(\.exe)?$/i.test(words[i]); i++) {
      const w = words[i]
      const [flag, inline] =
        w.startsWith('--') && w.includes('=')
          ? [w.slice(0, w.indexOf('=')), w.slice(w.indexOf('=') + 1)]
          : [w, null]
      const val = (): string => inline ?? next()
      switch (flag) {
        case '-X':
        case '--request':
          method = val().toUpperCase()
          break
        case '-H':
        case '--header': {
          const h = val()
          const c = h.indexOf(':')
          if (c > 0) headers.push([h.slice(0, c).trim(), h.slice(c + 1).trim()])
          break
        }
        case '-d':
        case '--data':
        case '--data-raw':
        case '--data-binary':
        case '--data-ascii':
        case '--data-urlencode':
          data.push(val())
          break
        case '--json':
          data.push(val())
          if (!headers.some(([k]) => /^content-type$/i.test(k)))
            headers.push(['Content-Type', 'application/json'])
          if (!headers.some(([k]) => /^accept$/i.test(k))) headers.push(['Accept', 'application/json'])
          break
        case '-u':
        case '--user':
          val()
          headers.push(['Authorization', 'Basic {{basicAuth}}'])
          break
        case '-b':
        case '--cookie':
          headers.push(['Cookie', val()])
          break
        case '-A':
        case '--user-agent':
          headers.push(['User-Agent', val()])
          break
        case '-e':
        case '--referer':
          headers.push(['Referer', val()])
          break
        case '--url':
          url = val()
          break
        case '-G':
        case '--get':
          get = true
          break
        case '-o':
        case '--output':
        case '-m':
        case '--max-time':
        case '--connect-timeout':
        case '-w':
        case '--write-out':
        case '--cacert':
        case '--cert':
        case '--key':
        case '-x':
        case '--proxy':
        case '-F':
        case '--form':
          val()
          break
        default:
          if (!w.startsWith('-') && !url) url = w
      }
    }
    if (!url) continue
    if (!/^[a-z]+:\/\//i.test(url) && !url.startsWith('{{')) url = `https://${url}`
    let body = data.join('&')
    if (get && body) {
      url += (url.includes('?') ? '&' : '?') + body
      body = ''
    }
    const m = (method ?? (body ? 'POST' : 'GET')) as HttpMethod
    if (!METHODS.has(m)) continue
    let path = url
    try {
      path = new URL(url).pathname
    } catch {
      /* fica a url */
    }
    out.push({ name: `${m} ${path}`.slice(0, 80), method: m, url, headers, body })
    if (out.length >= MAX_REQUESTS) break
  }
  return out
}

// ---------------------------------------------------------------- OpenAPI

type Json = unknown

function resolveRef(doc: Record<string, unknown>, ref: string): Json {
  if (!ref.startsWith('#/')) return undefined
  let cur: Json = doc
  for (const part of ref.slice(2).split('/')) {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~')
    if (!isRecord(cur)) return undefined
    cur = cur[key]
  }
  return cur
}

/** Exemplo de corpo a partir do schema (com limite de profundidade e sem ciclos). */
function sample(doc: Record<string, unknown>, schema: Json, depth = 0, seen = new Set<string>()): Json {
  if (!isRecord(schema) || depth > 6) return null
  if (typeof schema.$ref === 'string') {
    if (seen.has(schema.$ref)) return null
    return sample(doc, resolveRef(doc, schema.$ref), depth + 1, new Set([...seen, schema.$ref]))
  }
  if (schema.example !== undefined) return schema.example
  if (Array.isArray(schema.examples) && schema.examples.length) return schema.examples[0]
  if (schema.default !== undefined) return schema.default
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0]
  for (const k of ['allOf', 'oneOf', 'anyOf'] as const) {
    const list = schema[k]
    if (Array.isArray(list) && list.length) {
      if (k === 'allOf') {
        const merged: Record<string, unknown> = {}
        for (const s of list) {
          const v = sample(doc, s, depth + 1, seen)
          if (isRecord(v)) Object.assign(merged, v)
        }
        return merged
      }
      return sample(doc, list[0], depth + 1, seen)
    }
  }
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type
  if (type === 'object' || isRecord(schema.properties)) {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(isRecord(schema.properties) ? schema.properties : {}).slice(0, 40))
      out[k] = sample(doc, v, depth + 1, seen)
    return out
  }
  if (type === 'array') return [sample(doc, schema.items, depth + 1, seen)]
  if (type === 'integer' || type === 'number') return 0
  if (type === 'boolean') return false
  if (type === 'string') {
    const f = schema.format
    return f === 'date-time'
      ? '2026-01-01T00:00:00Z'
      : f === 'date'
        ? '2026-01-01'
        : f === 'email'
          ? 'nome@exemplo.com'
          : f === 'uuid'
            ? '00000000-0000-0000-0000-000000000000'
            : ''
  }
  return null
}

function parseOpenApi(doc: Record<string, unknown>): Omit<ImportResult, 'removedSecrets' | 'variables'> {
  const info = isRecord(doc.info) ? doc.info : {}
  const title = typeof info.title === 'string' ? info.title : 'API'
  let baseUrl: string | null = null
  if (Array.isArray(doc.servers) && isRecord(doc.servers[0]) && typeof doc.servers[0].url === 'string')
    baseUrl = doc.servers[0].url
  else if (typeof doc.host === 'string')
    baseUrl = `${Array.isArray(doc.schemes) && doc.schemes[0] === 'http' ? 'http' : 'https'}://${doc.host}${typeof doc.basePath === 'string' ? doc.basePath : ''}`
  // Segurança global: bearer/apiKey vira cabeçalho com variável.
  const schemes =
    isRecord(doc.components) && isRecord(doc.components.securitySchemes)
      ? doc.components.securitySchemes
      : isRecord(doc.securityDefinitions)
        ? doc.securityDefinitions
        : {}
  const authHeaders = (security: Json): Array<[string, string]> => {
    const out: Array<[string, string]> = []
    for (const req of Array.isArray(security) ? security : []) {
      if (!isRecord(req)) continue
      for (const name of Object.keys(req)) {
        const s = schemes[name]
        if (!isRecord(s)) continue
        if ((s.type === 'http' && s.scheme === 'bearer') || s.type === 'oauth2' || s.type === 'openIdConnect')
          out.push(['Authorization', 'Bearer {{token}}'])
        else if (s.type === 'http' && s.scheme === 'basic') out.push(['Authorization', 'Basic {{basicAuth}}'])
        else if (s.type === 'apiKey' && s.in === 'header' && typeof s.name === 'string')
          out.push([s.name, `{{${varFor(s.name)}}}`])
      }
      if (out.length) break
    }
    return out
  }
  const requests: ImportedRequest[] = []
  const paths = isRecord(doc.paths) ? doc.paths : {}
  for (const [path, item] of Object.entries(paths)) {
    if (!isRecord(item)) continue
    const shared = Array.isArray(item.parameters) ? item.parameters : []
    for (const [m, op] of Object.entries(item)) {
      const method = m.toUpperCase()
      if (!METHODS.has(method) || !isRecord(op)) continue
      const params = [...shared, ...(Array.isArray(op.parameters) ? op.parameters : [])]
        .map((p) => (isRecord(p) && typeof p.$ref === 'string' ? resolveRef(doc, p.$ref) : p))
        .filter(isRecord)
      const query = params.filter(
        (p) => p.in === 'query' && p.required === true && typeof p.name === 'string',
      )
      const headerParams = params.filter((p) => p.in === 'header' && typeof p.name === 'string')
      const url =
        '{{baseUrl}}' +
        path.replace(/\{([^}]+)\}/g, (_, n: string) => `{{${n.replace(/[^\w.-]/g, '_')}}}`) +
        (query.length
          ? '?' + query.map((p) => `${p.name}={{${String(p.name).replace(/[^\w.-]/g, '_')}}}`).join('&')
          : '')
      const headers: Array<[string, string]> = [
        ...authHeaders(op.security ?? doc.security),
        ...headerParams.map((p): [string, string] => [String(p.name), `{{${varFor(String(p.name))}}}`]),
      ]
      let body = ''
      const rb =
        isRecord(op.requestBody) && typeof op.requestBody.$ref === 'string'
          ? resolveRef(doc, op.requestBody.$ref)
          : op.requestBody
      const content = isRecord(rb) && isRecord(rb.content) ? rb.content : null
      const json = content
        ? (content['application/json'] ?? Object.entries(content).find(([k]) => k.includes('json'))?.[1])
        : null
      if (isRecord(json)) {
        const ex =
          json.example ??
          (isRecord(json.examples)
            ? Object.values(json.examples)
                .map((e) => (isRecord(e) ? e.value : undefined))
                .find((v) => v !== undefined)
            : undefined)
        body = JSON.stringify(ex ?? sample(doc, json.schema), null, 2)
        headers.push(['Content-Type', 'application/json'])
      } else {
        // Swagger 2: parâmetro "in: body"
        const bodyParam = params.find((p) => p.in === 'body')
        if (bodyParam) {
          body = JSON.stringify(sample(doc, bodyParam.schema), null, 2)
          headers.push(['Content-Type', 'application/json'])
        }
      }
      const label =
        (typeof op.summary === 'string' && op.summary.trim()) ||
        (typeof op.operationId === 'string' && op.operationId) ||
        `${method} ${path}`
      requests.push({
        name: label.replace(/\s+/g, ' ').slice(0, 80),
        method: method as HttpMethod,
        url,
        headers,
        body,
      })
      if (requests.length >= MAX_REQUESTS) break
    }
    if (requests.length >= MAX_REQUESTS) break
  }
  return { kind: 'openapi', title, requests, baseUrl }
}

// ---------------------------------------------------------------- Postman

function parsePostman(doc: Record<string, unknown>): Omit<ImportResult, 'removedSecrets' | 'variables'> {
  const info = isRecord(doc.info) ? doc.info : {}
  const title = typeof info.name === 'string' ? info.name : 'Coleção'
  const requests: ImportedRequest[] = []
  const authHeader = (auth: Json): Array<[string, string]> => {
    if (!isRecord(auth)) return []
    if (auth.type === 'bearer') return [['Authorization', 'Bearer {{token}}']]
    if (auth.type === 'basic') return [['Authorization', 'Basic {{basicAuth}}']]
    if (auth.type === 'apikey') {
      const list = Array.isArray(auth.apikey) ? auth.apikey.filter(isRecord) : []
      const key = list.find((x) => x.key === 'key')?.value
      const where = list.find((x) => x.key === 'in')?.value
      if (typeof key === 'string' && where !== 'query') return [[key, `{{${varFor(key)}}}`]]
    }
    return []
  }
  const walk = (items: Json, prefix: string, inherited: Json): void => {
    for (const it of Array.isArray(items) ? items : []) {
      if (!isRecord(it) || requests.length >= MAX_REQUESTS) continue
      const name = typeof it.name === 'string' ? it.name : ''
      const auth = it.auth ?? inherited
      if (Array.isArray(it.item)) {
        walk(it.item, prefix ? `${prefix} / ${name}` : name, auth)
        continue
      }
      const r = it.request
      if (!isRecord(r) && typeof r !== 'string') continue
      const req = typeof r === 'string' ? { url: r } : r
      const method = (typeof req.method === 'string' ? req.method : 'GET').toUpperCase()
      if (!METHODS.has(method)) continue
      const url =
        typeof req.url === 'string'
          ? req.url
          : isRecord(req.url) && typeof req.url.raw === 'string'
            ? req.url.raw
            : ''
      if (!url) continue
      const headers: Array<[string, string]> = [
        ...authHeader(req.auth ?? auth),
        ...(Array.isArray(req.header) ? req.header : [])
          .filter(
            (h): h is Record<string, unknown> =>
              isRecord(h) && h.disabled !== true && typeof h.key === 'string',
          )
          .map((h): [string, string] => [String(h.key), typeof h.value === 'string' ? h.value : '']),
      ]
      let body = ''
      const b = req.body
      if (isRecord(b)) {
        if (b.mode === 'raw' && typeof b.raw === 'string') body = b.raw
        else if (b.mode === 'urlencoded' && Array.isArray(b.urlencoded)) {
          body = b.urlencoded
            .filter((p): p is Record<string, unknown> => isRecord(p) && p.disabled !== true)
            .map(
              (p) =>
                `${encodeURIComponent(String(p.key ?? ''))}=${encodeURIComponent(String(p.value ?? ''))}`,
            )
            .join('&')
          if (!headers.some(([k]) => /^content-type$/i.test(k)))
            headers.push(['Content-Type', 'application/x-www-form-urlencoded'])
        } else if (b.mode === 'graphql' && isRecord(b.graphql)) {
          body = JSON.stringify(
            { query: b.graphql.query ?? '', variables: b.graphql.variables ?? {} },
            null,
            2,
          )
          if (!headers.some(([k]) => /^content-type$/i.test(k)))
            headers.push(['Content-Type', 'application/json'])
        }
      }
      requests.push({
        name: (prefix ? `${prefix} / ${name}` : name || `${method} ${url}`).slice(0, 80),
        method: method as HttpMethod,
        url,
        headers,
        body,
      })
    }
  }
  walk(doc.item, '', doc.auth)
  return { kind: 'postman', title, requests, baseUrl: null }
}

// ---------------------------------------------------------------- entrada

/** Reconhece o formato e importa. Lança erro com mensagem clara se não reconhecer. */
export function importRequests(text: string): ImportResult {
  if (text.length > MAX_INPUT) throw new Error('Arquivo grande demais para importar (máximo 5 MB).')
  const trimmed = text.trim()
  if (!trimmed) throw new Error('Cole um cURL, uma especificação OpenAPI ou uma coleção do Postman.')
  let base: Omit<ImportResult, 'removedSecrets' | 'variables'>
  if (/^curl(\.exe)?\s/i.test(trimmed) || /\n\s*curl(\.exe)?\s/i.test(trimmed)) {
    const requests = parseCurl(trimmed)
    if (!requests.length) throw new Error('Não achei a URL no comando curl.')
    base = { kind: 'curl', title: 'importado', requests, baseUrl: null }
  } else {
    let doc: unknown
    try {
      // JSON_SCHEMA: sem tipos especiais do YAML (nada de !!js/function, datas viram texto).
      doc = trimmed.startsWith('{')
        ? JSON.parse(trimmed)
        : loadYaml(trimmed, { schema: JSON_SCHEMA, json: true })
    } catch (err) {
      throw new Error(
        `Não consegui ler o arquivo: ${err instanceof Error ? err.message.split('\n')[0] : 'formato inválido'}.`,
        { cause: err },
      )
    }
    if (!isRecord(doc)) throw new Error('Formato não reconhecido.')
    if (typeof doc.openapi === 'string' || typeof doc.swagger === 'string') base = parseOpenApi(doc)
    else if (isRecord(doc.info) && Array.isArray(doc.item)) base = parsePostman(doc)
    else
      throw new Error(
        'Formato não reconhecido: esperava cURL, OpenAPI (JSON ou YAML) ou coleção do Postman (v2).',
      )
    if (!base.requests.length) throw new Error('Nenhuma requisição encontrada no arquivo.')
  }
  const removed = new Set<string>()
  const requests = base.requests.map((r) => scrub(r, removed))
  return { ...base, requests, variables: variablesOf(requests), removedSecrets: [...removed] }
}

/** Monta o texto do arquivo .http. */
export function toHttpFile(result: Pick<ImportResult, 'requests' | 'kind' | 'title'>): string {
  const head = `# Importado de ${result.kind === 'curl' ? 'cURL' : result.kind === 'openapi' ? 'OpenAPI' : 'Postman'}: ${result.title}\n`
  const blocks = result.requests.map((r) => {
    const lines = [`### ${r.name.replace(/\r?\n/g, ' ')}`, `${r.method} ${r.url}`]
    for (const [k, v] of r.headers) lines.push(`${k}: ${v.replace(/\r?\n/g, ' ')}`)
    if (r.body) lines.push('', r.body.replace(/\n###/g, '\n # ##'))
    return lines.join('\n')
  })
  return `${head}\n${blocks.join('\n\n')}\n`
}
