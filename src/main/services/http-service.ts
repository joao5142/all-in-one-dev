import { isLoopbackHost } from '../../shared/net'
import {
  HTTP_METHODS,
  applyVariables,
  environmentHosts,
  normalizeEnvironment,
  secretName,
  type HttpEnvironment,
  type HttpResponse,
  type HttpSendInput,
  type HttpSendResult,
} from '../../shared/http'

const TIMEOUT_MS = 30_000
const MAX_BODY = 5 * 1024 * 1024
/** Segredos do próprio app: nunca saem numa requisição. */
const APP_SECRETS = /^OPENROUTER_/i
const TEXT_TYPE =
  /^(text\/|application\/(json|xml|javascript|x-www-form-urlencoded|problem\+json|[\w.-]+\+(json|xml)))/i
const WRITES = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export interface PreparedRequest {
  method: string
  url: string
  headers: Array<[string, string]>
  body: string
  /** Valores dos segredos usados, para esconder na resposta. */
  secrets: string[]
  /** O que precisa de confirmação do usuário antes de enviar. */
  reasons: string[]
}

/**
 * Monta a requisição: troca as variáveis do ambiente, busca os segredos
 * ("env:NOME") no .env do app e confere o destino. Pura, para ser testada.
 */
export function prepareRequest(
  input: HttpSendInput,
  readSecret: (name: string) => string | undefined,
): PreparedRequest {
  const env: HttpEnvironment | null = input.environment ? normalizeEnvironment(input.environment) : null
  const method = String(input.request?.method ?? '').toUpperCase()
  if (!(HTTP_METHODS as readonly string[]).includes(method)) throw new Error('Método inválido.')

  const secrets = new Map<string, string>()
  const missing = new Set<string>()
  const fill = (text: string): string =>
    applyVariables(String(text ?? ''), (name) => {
      const value = env?.vars[name]
      if (value === undefined) {
        missing.add(name)
        return undefined
      }
      const secret = secretName(value)
      if (!secret) return value
      if (APP_SECRETS.test(secret))
        throw new Error(`"${secret}" é uma chave do próprio app e não pode ser usada numa requisição.`)
      const found = readSecret(secret)
      if (!found)
        throw new Error(`A variável ${secret} não está no arquivo .env do app. Adicione "${secret}=…" lá.`)
      secrets.set(secret, found)
      return found
    })

  const urlText = fill(input.request.url).trim()
  const headers = (input.request.headers ?? [])
    .slice(0, 60)
    .map(([k, v]): [string, string] => [String(k), fill(v)])
  const body = fill(input.request.body)
  if (missing.size)
    throw new Error(
      `Variável sem valor${env ? ` no ambiente "${env.name}"` : ' (nenhum ambiente escolhido)'}: ${[...missing].map((m) => `{{${m}}}`).join(', ')}.`,
    )
  let url: URL
  try {
    url = new URL(urlText)
  } catch {
    throw new Error(`Endereço inválido: ${urlText.slice(0, 120)}`)
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Só http e https.')
  // http (sem criptografia) só para este computador; para fora, só https.
  if (url.protocol === 'http:' && !isLoopbackHost(url.hostname))
    throw new Error(
      `Para fora deste computador, só https: troque http://${url.host} por https://${url.host}.`,
    )
  for (const [k, v] of headers) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(k) || /[\r\n]/.test(v))
      throw new Error(`Cabeçalho inválido: ${k}`)
  }

  const reasons: string[] = []
  if (env?.production && WRITES.has(method))
    reasons.push(`${method} em PRODUÇÃO (${env.name}): isso altera dados de verdade.`)
  if (secrets.size) {
    // Um arquivo .http alterado por engano (ou por outro programa) não leva o token para outro lugar em silêncio.
    if (!environmentHosts(env).includes(url.host.toLowerCase()))
      reasons.push(
        `O segredo ${[...secrets.keys()].join(', ')} vai para ${url.host}, que não é um endereço das variáveis do ambiente.`,
      )
  }
  return {
    method,
    url: url.toString(),
    headers,
    body: WRITES.has(method) || body ? body : '',
    secrets: [...secrets.values()],
    reasons,
  }
}

/** Tira os valores dos segredos de um texto que volta para a tela. */
export function maskSecrets(text: string, secrets: string[]): string {
  let out = text
  for (const s of secrets) if (s.length >= 4) out = out.split(s).join('•••')
  return out
}

async function readLimited(res: Response): Promise<{ data: Uint8Array; truncated: boolean }> {
  const reader = res.body?.getReader()
  if (!reader) return { data: new Uint8Array(), truncated: false }
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => undefined)
      return { data: Buffer.concat(chunks).subarray(0, MAX_BODY), truncated: true }
    }
  }
  return { data: Buffer.concat(chunks), truncated: false }
}

/** Envia a requisição (do processo principal, sem as restrições de navegador) e devolve a resposta. */
export async function sendHttp(
  input: HttpSendInput,
  readSecret: (name: string) => string | undefined,
): Promise<HttpSendResult> {
  const req = prepareRequest(input, readSecret)
  if (req.reasons.length && !input.confirmed) return { kind: 'confirm', reasons: req.reasons }

  const started = Date.now()
  let res: Response
  try {
    res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: req.body && req.method !== 'GET' && req.method !== 'HEAD' ? req.body : undefined,
      // Redirecionamento não é seguido: ele levaria o Authorization para outro endereço.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (err) {
    const cause = (err as { cause?: { code?: string; message?: string } }).cause
    const name = (err as Error).name
    if (name === 'TimeoutError' || name === 'AbortError')
      // eslint-disable-next-line preserve-caught-error -- sem `cause`: o erro original pode trazer a URL com segredo
      throw new Error(`Sem resposta em ${TIMEOUT_MS / 1000} s.`)
    const code = cause?.code ?? ''
    const why =
      code === 'ECONNREFUSED'
        ? 'conexão recusada (o servidor está no ar?)'
        : code === 'ENOTFOUND'
          ? 'endereço não encontrado (DNS). Precisa de VPN?'
          : /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(code)
            ? `certificado não confiável (${code})`
            : maskSecrets(cause?.message ?? (err as Error).message, req.secrets)
    // eslint-disable-next-line preserve-caught-error -- sem `cause`: o erro original pode trazer a URL com segredo
    throw new Error(`Não consegui enviar: ${why}.`)
  }
  const { data, truncated } = await readLimited(res)
  const type = res.headers.get('content-type') ?? ''
  const binary = data.byteLength > 0 && !TEXT_TYPE.test(type) && data.subarray(0, 2000).includes(0)
  const response: HttpResponse = {
    status: res.status,
    statusText: res.statusText,
    headers: [...res.headers.entries()].map(([k, v]): [string, string] => [k, maskSecrets(v, req.secrets)]),
    body: binary ? '' : maskSecrets(new TextDecoder().decode(data), req.secrets),
    truncated,
    binary,
    ms: Date.now() - started,
    bytes: data.byteLength,
    url: maskSecrets(req.url, req.secrets),
  }
  return { kind: 'response', response }
}
