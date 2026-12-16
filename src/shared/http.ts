/**
 * Cliente HTTP: requisições em arquivos `.http` (mesmo formato do REST Client do
 * VS Code) e ambientes com variáveis. Arquivo puro, usado pela interface e pelo
 * processo principal (que é quem envia).
 *
 *   ### Listar guias
 *   GET {{baseUrl}}/v1/guias?status=aberta
 *   Authorization: Bearer {{token}}
 *
 *   ### Criar guia
 *   POST {{baseUrl}}/v1/guias
 *   Content-Type: application/json
 *
 *   { "tipo": "consulta" }
 */

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const
export type HttpMethod = (typeof HTTP_METHODS)[number]

export interface HttpRequest {
  name: string
  method: HttpMethod
  url: string
  headers: Array<[string, string]>
  body: string
  /** Linha do método (0 = primeira do arquivo). */
  line: number
  /** Primeira linha do bloco (a do "###", quando existe). */
  from: number
}

export interface HttpEnvironment {
  id: string
  name: string
  /** Produção: pede confirmação antes de qualquer método que altera dados. */
  production: boolean
  /**
   * Variáveis. Um valor "env:NOME" é um segredo: fica no arquivo .env do app
   * (o mesmo da chave do assistente) e só o processo principal o lê, na hora de enviar.
   */
  vars: Record<string, string>
}

export interface HttpSendInput {
  request: Pick<HttpRequest, 'method' | 'url' | 'headers' | 'body'>
  environment: HttpEnvironment | null
  /** O usuário já confirmou os avisos (produção, segredo indo para outro endereço). */
  confirmed?: boolean
}

export interface HttpResponse {
  status: number
  statusText: string
  headers: Array<[string, string]>
  body: string
  /** O corpo passou do limite e foi cortado. */
  truncated: boolean
  /** O corpo não é texto (imagem, PDF…): `body` vem vazio. */
  binary: boolean
  ms: number
  bytes: number
  /** Endereço final, com os segredos escondidos. */
  url: string
}

export type HttpSendResult =
  | { kind: 'response'; response: HttpResponse }
  /** Falta confirmar: a interface pergunta e reenvia com `confirmed`. */
  | { kind: 'confirm'; reasons: string[] }

const METHOD_SET = new Set<string>(HTTP_METHODS)
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** Separa o arquivo em requisições. Linhas "#" e "//" são comentários; "###" começa outra requisição. */
export function parseHttpFile(text: string): HttpRequest[] {
  const lines = text.split(/\r?\n/)
  const out: HttpRequest[] = []
  let start = 0
  let from = 0
  const flush = (end: number, title: string) => {
    let name = title
    let i = start
    // Comentários e linhas vazias antes da linha do método.
    for (; i < end; i++) {
      const line = lines[i].trim()
      const named = /^(?:#|\/\/)\s*@name\s+(.+)$/.exec(line)
      if (named) name ||= named[1].trim()
      else if (line && !/^(#|\/\/)/.test(line)) break
    }
    if (i >= end) return
    const first = /^(?:([A-Za-z]+)\s+)?(\S.*?)(?:\s+HTTP\/[\d.]+)?$/.exec(lines[i].trim())
    if (!first) return
    const method = (first[1] ?? 'GET').toUpperCase()
    if (!METHOD_SET.has(method)) return
    const line = i
    const headers: Array<[string, string]> = []
    for (i++; i < end && lines[i].trim() !== ''; i++) {
      if (/^\s*(#|\/\/)/.test(lines[i])) continue
      const h = /^([^:\s]+)\s*:\s*(.*)$/.exec(lines[i].trim())
      if (h) headers.push([h[1], h[2]])
    }
    const body = lines
      .slice(i + 1, end)
      .join('\n')
      .trim()
    out.push({
      name: name || `${method} ${first[2]}`.slice(0, 80),
      method: method as HttpMethod,
      url: first[2],
      headers,
      body,
      line,
      from,
    })
  }
  let title = ''
  lines.forEach((raw, i) => {
    const sep = /^###\s*(.*)$/.exec(raw)
    if (!sep) return
    flush(i, title)
    title = sep[1].trim()
    start = i + 1
    from = i
  })
  flush(lines.length, title)
  return out
}

/** Valor "env:NOME" → "NOME"; qualquer outro valor → null. */
export function secretName(value: string): string | null {
  const m = /^env:([A-Za-z_][A-Za-z0-9_]*)$/.exec(value.trim())
  return m ? m[1] : null
}

/** Nomes das variáveis `{{nome}}` usadas num texto. */
export const variablesIn = (text: string): string[] => [
  ...new Set([...text.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map((m) => m[1])),
]

/** Troca `{{nome}}` pelo valor que `lookup` devolver; o que ele não conhecer fica como está. */
export function applyVariables(text: string, lookup: (name: string) => string | undefined): string {
  return text.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (all, name: string) => lookup(name) ?? all)
}

/** Texto como aparece na tela: variáveis comuns resolvidas e segredos como `••• (NOME)`. */
export function previewText(text: string, env: HttpEnvironment | null): string {
  return applyVariables(text, (name) => {
    const value = env?.vars[name]
    if (value === undefined) return undefined
    const secret = secretName(value)
    return secret ? `•••(${secret})` : value
  })
}

/** Endereços (host) que aparecem nas variáveis comuns do ambiente: para onde os segredos dele podem ir. */
export function environmentHosts(env: HttpEnvironment | null): string[] {
  const hosts: string[] = []
  for (const value of Object.values(env?.vars ?? {})) {
    if (secretName(value)) continue
    try {
      if (/^https?:\/\//i.test(value)) hosts.push(new URL(value).host.toLowerCase())
    } catch {
      // não é um endereço
    }
  }
  return [...new Set(hosts)]
}

const shellQuote = (s: string): string => `'${s.replace(/'/g, `'\\''`)}'`

/** Comando curl equivalente. Os segredos saem como `$NOME`, nunca com o valor. */
export function toCurl(
  request: Pick<HttpRequest, 'method' | 'url' | 'headers' | 'body'>,
  env: HttpEnvironment | null,
): string {
  let usesSecret = false
  const fill = (text: string): string =>
    applyVariables(text, (name) => {
      const value = env?.vars[name]
      if (value === undefined) return undefined
      const secret = secretName(value)
      if (secret) usesSecret = true
      return secret ? `$${secret}` : value
    })
  // Com segredo, aspas duplas (para o shell trocar $NOME); sem, aspas simples.
  const quote = (text: string): string => {
    const filled = fill(text)
    return /\$[A-Za-z_]/.test(filled) && usesSecret
      ? `"${filled.replace(/(["\\`])/g, '\\$1')}"`
      : shellQuote(filled)
  }
  const parts = [`curl -X ${request.method} ${quote(request.url)}`]
  for (const [k, v] of request.headers) parts.push(`  -H ${quote(`${k}: ${v}`)}`)
  if (request.body) parts.push(`  --data-raw ${quote(request.body)}`)
  return parts.join(' \\\n')
}

export function normalizeEnvironment(raw: unknown): HttpEnvironment | null {
  if (!isRecord(raw)) return null
  const vars: Record<string, string> = {}
  for (const [k, v] of Object.entries(isRecord(raw.vars) ? raw.vars : {}).slice(0, 100)) {
    if (/^[\w.-]{1,60}$/.test(k) && typeof v === 'string') vars[k] = v.slice(0, 2000)
  }
  const name = str(raw.name, 80).trim()
  if (!name) return null
  return { id: str(raw.id, 60) || name, name, production: raw.production === true, vars }
}

export function normalizeEnvironments(raw: unknown): HttpEnvironment[] {
  return (Array.isArray(raw) ? raw : [])
    .map(normalizeEnvironment)
    .filter((e): e is HttpEnvironment => e !== null)
    .slice(0, 50)
}

export const HTTP_TEMPLATE = `### Exemplo: troque pelo seu endpoint
GET {{baseUrl}}/health
Accept: application/json

### Com corpo e token do ambiente
# O token fica no .env do app; no ambiente, use o valor "env:NOME_DA_VARIAVEL".
POST {{baseUrl}}/v1/itens
Authorization: Bearer {{token}}
Content-Type: application/json

{
  "nome": "teste"
}
`

/** Requisição em que o cursor está (a última que começa na linha ou antes dela). */
export function requestAtLine(requests: HttpRequest[], line: number): number {
  let found = requests.length ? 0 : -1
  requests.forEach((r, i) => {
    if (r.from <= line) found = i
  })
  return found
}
