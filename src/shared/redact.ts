/**
 * Guarda contra vazamento de credenciais: tudo o que vai para o modelo (conteúdo
 * de arquivos, resultados de busca, histórico do Claude Code, commits e as
 * próprias mensagens do usuário) passa por `redactSecrets` antes de sair.
 *
 * É uma rede por padrões conhecidos, não uma garantia: uma senha solta no meio
 * de um texto, sem nada que a identifique, não é reconhecida. Por isso ela vem
 * DEPOIS da lista "Nunca ler", que impede o arquivo de ser aberto.
 */

export const REDACTED_MARK = '[OCULTADO'
const mark = (kind: string): string => `${REDACTED_MARK}: ${kind}]`

interface Rule {
  kind: string
  pattern: RegExp
  /** Grupo que contém o segredo (o resto da ocorrência é mantido). Padrão: a ocorrência toda. */
  group?: number
}

/** Nomes de campo que indicam segredo, em português e inglês. */
const SECRET_NAME =
  '(?:pass(?:word|wd)?|pwd|senha|secret|segredo|token|api[_-]?key|apikey|access[_-]?key|private[_-]?key|client[_-]?secret|auth(?:orization)?|credential|credencial|chave)'

const RULES: Rule[] = [
  {
    kind: 'chave privada',
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  },
  { kind: 'chave OpenRouter', pattern: /\bsk-or-[A-Za-z0-9_-]{16,}/g },
  { kind: 'chave Anthropic', pattern: /\bsk-ant-[A-Za-z0-9_-]{16,}/g },
  { kind: 'chave de API', pattern: /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}/g },
  { kind: 'chave AWS', pattern: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g },
  { kind: 'token GitHub', pattern: /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/g },
  { kind: 'token GitLab', pattern: /\bglpat-[A-Za-z0-9_-]{18,}/g },
  { kind: 'token Slack', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/g },
  { kind: 'chave Google', pattern: /\bAIza[A-Za-z0-9_-]{30,}/g },
  { kind: 'chave Stripe', pattern: /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { kind: 'token npm', pattern: /\bnpm_[A-Za-z0-9]{30,}/g },
  { kind: 'token JWT', pattern: /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g },
  { kind: 'token', pattern: /\b(?:Bearer|Basic)\s+([A-Za-z0-9._~+/=-]{16,})/gi, group: 1 },
  // usuario:senha@servidor em URLs de banco, git, etc.
  { kind: 'senha na URL', pattern: /\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:([^\s@/]{3,})@/gi, group: 1 },
  // SENHA=valor, "token": "valor", password: valor
  {
    kind: 'valor de credencial',
    pattern: new RegExp(
      `["']?[\\w.-]*${SECRET_NAME}[\\w.-]*["']?\\s*[:=]\\s*(?:"([^"\\n]{4,})"|'([^'\\n]{4,})'|([^\\s"',;}{]{4,}))`,
      'gi',
    ),
    group: -1,
  },
  // "token do strapi = 9f8e7d…": nome, algumas palavras e um valor com cara de segredo (8+ sem espaço, com número)
  {
    kind: 'valor de credencial',
    pattern: new RegExp(
      `\\b${SECRET_NAME}(?:[ \\t]+[\\w.-]+){1,4}[ \\t]*[:=][ \\t]*((?=[^\\s]*\\d)[^\\s"',;]{8,})`,
      'gi',
    ),
    group: 1,
  },
]

/** Valores que claramente não são segredo (para não poluir o texto à toa). */
const HARMLESS =
  /^(?:true|false|null|undefined|none|string|number|boolean|\*+|x+|<.*|\$\{.*|process\.env\.\w+|env\(.*\)|your[_-].*|seu[_-].*|changeme|example|exemplo)$/i

export interface Redaction {
  text: string
  /** Quantos segredos foram ocultados. */
  count: number
}

export function redactSecrets(input: string): Redaction {
  let count = 0
  let text = input
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match: string, ...groups: unknown[]) => {
      if (match.includes(REDACTED_MARK)) return match
      let secret = match
      if (rule.group === -1)
        secret = (groups.slice(0, 3).find((g) => typeof g === 'string') as string | undefined) ?? ''
      else if (rule.group) secret = String(groups[rule.group - 1] ?? '')
      if (!secret || HARMLESS.test(secret)) return match
      count++
      return rule.group ? match.replace(secret, mark(rule.kind)) : mark(rule.kind)
    })
  }
  return { text, count }
}

/** Aplica `redactSecrets` a todos os textos de um valor qualquer (objeto, lista…). */
export function redactDeep<T>(value: T): { value: T; count: number } {
  let count = 0
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') {
      const r = redactSecrets(v)
      count += r.count
      return r.text
    }
    if (Array.isArray(v)) return v.map(walk)
    if (typeof v === 'object' && v !== null) {
      return Object.fromEntries(Object.entries(v).map(([k, item]) => [k, walk(item)]))
    }
    return v
  }
  return { value: walk(value) as T, count }
}
