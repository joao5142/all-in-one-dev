/**
 * Assistente: conversa com um modelo (via OpenRouter) que só enxerga a pasta
 * da biblioteca. Tipos trocados entre o processo principal e a interface.
 */

/** O que o assistente fez num passo, para a tela mostrar e o usuário conferir. */
export type ActivityKind =
  | 'list'
  | 'read'
  | 'search'
  | 'create'
  | 'edit'
  | 'move'
  | 'delete'
  | 'hours'
  /** O pedido está fora do que o assistente faz: a tela mostra o botão "O que ele faz". */
  | 'scope'
  /** Agente SQL: alteração proposta (não executada), para o usuário revisar e rodar com prévia. */
  | 'propose'

export interface AssistantActivity {
  id: string
  kind: ActivityKind
  /** Caminho relativo à biblioteca (ou descrição curta, nas Horas). */
  target: string
  /** Resumo do resultado: "2,1 KB", "3 resultados", ou a mensagem de erro. */
  detail: string
  ok: boolean
  /** Ainda rodando: a mesma ação chega de novo (mesmo id) quando terminar. */
  running?: boolean
  /** SQL que o agente SQL rodou (para abrir no editor). */
  sql?: string
}

export const WRITE_KINDS: readonly ActivityKind[] = ['create', 'edit', 'move', 'delete', 'hours']

export interface ChatTurn {
  role: 'user' | 'assistant'
  text: string
}

export interface AssistantUsage {
  inputTokens: number | null
  outputTokens: number | null
}

/** Eventos de uma resposta em andamento, na ordem em que acontecem. */
export type AssistantEvent =
  | { type: 'text'; delta: string }
  | { type: 'activity'; activity: AssistantActivity }
  | { type: 'done'; usage: AssistantUsage }
  | { type: 'error'; message: string }

/** Pasta extra que o assistente pode LER (nunca alterar), como um repositório. */
export interface ReadRoot {
  /** Apelido usado nas ferramentas, ex.: "aplicacao". */
  name: string
  path: string
}

export interface AssistantSettings {
  /** Id do modelo no OpenRouter, ex.: "google/gemini-2.5-flash-lite". Precisa aceitar ferramentas. */
  model: string
  /** Padrões "Nunca ler": caminhos que o assistente não lê, não lista e não altera. */
  deny: string[]
  /** Repositórios e pastas somente leitura. Só mudam pelo seletor de pasta do app. */
  readRoots: ReadRoot[]
  /** Deixa ler o histórico de sessões do Claude Code (somente leitura). */
  claudeCode: boolean
  /**
   * Como o usuário aparece nos commits: e-mails ou nomes (um trecho basta, ex.: "joao5142").
   * Vazio = o nome e o e-mail do git configurados em cada repositório.
   */
  gitIdentities: string[]
}

/** Autor que aparece nos repositórios liberados, para o usuário reconhecer os seus. */
export interface GitAuthor {
  author: string
  email: string
  commits: number
}

export interface AssistantStatus {
  settings: AssistantSettings
  /** A única pasta que o assistente alcança. */
  root: string
  hasKey: boolean
  /** De onde veio a chave: variável de ambiente ou qual arquivo .env. Nunca a chave em si. */
  keySource: string | null
  /** Onde criar o .env quando ainda não há chave. */
  envFile: string
  /** Pasta do histórico do Claude Code, se existir neste computador. */
  claudeCodeDir: string | null
  /** OPENROUTER_ASSISTANT_MODEL do .env: quando existe, vence o modelo de Ajustes. */
  modelFromEnv: string | null
  /** Clientes cadastrados na tela de Projetos (liga as ferramentas projetos_*). */
  projects: number
}

export const DEFAULT_ASSISTANT_SETTINGS: AssistantSettings = {
  model: 'google/gemini-2.5-flash-lite',
  deny: [
    '**/*senha*',
    '**/*password*',
    '**/*acesso*',
    '**/*credenc*',
    '**/*secret*',
    '**/*token*',
    '**/*key*',
    '**/.env*',
    '**/*.pem',
  ],
  readRoots: [],
  claudeCode: false,
  gitIdentities: [],
}

/**
 * Bloqueios fixos, que valem em qualquer pasta e não aparecem na lista editável:
 * arquivos de ambiente (onde fica a chave do OpenRouter), chaves e o interior do .git.
 */
export const BUILTIN_DENY: readonly string[] = [
  '**/.env',
  '**/.env.*',
  '**/*.pem',
  '**/*.pfx',
  '**/*.p12',
  '**/*.keystore',
  '**/id_rsa*',
  '**/id_ed25519*',
  '**/.npmrc',
  '**/.git',
  '**/.aws',
  '**/.ssh',
]

/**
 * Transforma um padrão simples em expressão regular.
 * `*` = qualquer trecho dentro de um nome; `**` = qualquer coisa, inclusive pastas; `?` = um caractere.
 * A comparação ignora maiúsculas.
 */
export function globToRegExp(pattern: string): RegExp {
  let out = ''
  const p = pattern.trim().replace(/\\/g, '/').replace(/^\/+/, '')
  for (let i = 0; i < p.length; i++) {
    const ch = p[i]
    if (ch === '*') {
      if (p[i + 1] === '*') {
        i++
        if (p[i + 1] === '/') {
          i++
          out += '(?:.*/)?'
        } else out += '.*'
      } else out += '[^/]*'
    } else if (ch === '?') out += '[^/]'
    else out += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${out}$`, 'i')
}

/** O caminho (ou alguma pasta acima dele) bate com algum padrão? */
export function isDenied(relPath: string, patterns: readonly string[]): boolean {
  const parts = relPath.split('/').filter(Boolean)
  const regs = patterns.filter((p) => p.trim()).map(globToRegExp)
  for (let i = 1; i <= parts.length; i++) {
    const prefix = parts.slice(0, i).join('/')
    if (regs.some((r) => r.test(prefix))) return true
  }
  return false
}

/** E-mails ou nomes do git: só caracteres que aparecem neles, sem repetição. */
export function cleanIdentities(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const id = typeof item === 'string' ? item.trim() : ''
    if (id && /^[\p{L}\d .@_+-]{1,80}$/u.test(id) && !out.some((o) => o.toLowerCase() === id.toLowerCase()))
      out.push(id)
  }
  return out.slice(0, 20)
}

export function normalizeAssistantSettings(raw: unknown): AssistantSettings {
  const data = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<AssistantSettings>
  const model = typeof data.model === 'string' && data.model.trim() ? data.model.trim().slice(0, 120) : null
  const deny = Array.isArray(data.deny)
    ? data.deny
        .filter((p): p is string => typeof p === 'string')
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 100)
    : null
  const readRoots: ReadRoot[] = []
  for (const item of Array.isArray(data.readRoots) ? data.readRoots : []) {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    const dir = typeof item?.path === 'string' ? item.path.trim() : ''
    if (name && dir && !readRoots.some((r) => r.name.toLowerCase() === name.toLowerCase())) {
      readRoots.push({ name, path: dir })
    }
  }
  return {
    model: model ?? DEFAULT_ASSISTANT_SETTINGS.model,
    deny: deny ?? [...DEFAULT_ASSISTANT_SETTINGS.deny],
    readRoots: readRoots.slice(0, 30),
    claudeCode: data.claudeCode === true,
    gitIdentities: cleanIdentities(data.gitIdentities),
  }
}

/**
 * Marcas que o filtro de dados pessoais do OpenRouter ("Guardrails", na conta do
 * usuário) põe no lugar do texto que ele acha que é dado pessoal. O filtro de
 * nomes e endereços é feito para inglês e troca palavras comuns em português
 * ("dezembro", "entendo", nomes de cliente), e o modelo deixa de entender a pergunta.
 */
const GUARDRAIL_NAMES = [
  'PERSON_NAME',
  'ADDRESS',
  'EMAIL',
  'PHONE',
  'IP_ADDRESS',
  'SSN',
  'CREDIT_CARD',
  'REDACTED',
]
const GUARDRAIL_MARK = new RegExp(`\\[(${GUARDRAIL_NAMES.join('|')})\\]`, 'g')

/**
 * O filtro roda de novo sobre texto que ele mesmo já marcou (o histórico volta a cada
 * pergunta) e troca letras dentro das próprias marcas: "[REDACTED]" vira
 * "[R[REDACTED]DACT[REDACTED]D]", depois pior. Cada letra de uma marca pode ter virado
 * outra marca; isso casa uma camada dessas.
 */
const NESTED_MARKS = GUARDRAIL_NAMES.map((name) => ({
  name,
  pattern: new RegExp(`\\[${[...name].map((ch) => `(?:${ch}|\\[[A-Z_]+\\])`).join('')}\\]`, 'g'),
}))

/** Desfaz as marcas aninhadas: cada pedaço volta a ser uma marca só, como "[REDACTED]". */
export function collapseGuardrailMarks(text: string): string {
  let out = text
  for (let i = 0; i < 8; i++) {
    let next = out
    for (const { name, pattern } of NESTED_MARKS) next = next.replace(pattern, `[${name}]`)
    if (next === out) break
    out = next
  }
  return out
}

/** Quais marcas do filtro do OpenRouter aparecem no texto (sem repetir). */
export function guardrailMarks(text: string): string[] {
  return [...new Set([...collapseGuardrailMarks(text).matchAll(GUARDRAIL_MARK)].map((m) => m[1]))]
}
