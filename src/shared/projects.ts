/**
 * Projetos: painel dos repositórios de cada cliente, comandos de um clique e o
 * mapa de acessos. Arquivo puro (sem Node nem DOM), usado pela interface e pelo
 * processo principal.
 */
import { redactSecrets } from './redact'

export interface ProjectGroup {
  id: string
  /** Nome do cliente (ou "Pessoal"). */
  name: string
  /** Pastas no computador: um repositório, ou uma pasta com repositórios dentro. */
  folders: string[]
}

export interface CustomCommand {
  id: string
  label: string
  /** Comando como seria digitado no terminal, rodado na pasta do repositório. */
  command: string
}

export interface ProjectsConfig {
  version: 1
  groups: ProjectGroup[]
  /** Comandos que o usuário adicionou, por pasta do repositório. */
  commands: Record<string, CustomCommand[]>
}

export interface RepoCommand {
  id: string
  label: string
  /** De onde veio: scripts do package.json, docker compose ou do usuário. */
  kind: 'script' | 'compose' | 'custom'
  /** O que vai rodar, para mostrar na dica. */
  text: string
}

export interface RepoStatus {
  path: string
  name: string
  groupId: string
  branch: string
  /** Arquivos alterados, novos ou em conflito. */
  changed: number
  ahead: number
  behind: number
  /** A branch acompanha uma remota? (Sem isso, "para enviar" não faz sentido.) */
  upstream: boolean
  lastCommit: { subject: string; date: string } | null
  commands: RepoCommand[]
  error: string | null
}

export interface RunInfo {
  id: string
  repo: string
  repoName: string
  label: string
  text: string
  startedAt: number
  running: boolean
  exitCode: number | null
  /** Endereço local que o programa anunciou (ex.: http://localhost:5173). */
  url: string | null
  /** Fim da saída (as últimas linhas). */
  output: string
}

export type RunEvent =
  | { type: 'start'; run: RunInfo }
  | { type: 'output'; id: string; chunk: string; url: string | null }
  | { type: 'exit'; id: string; exitCode: number | null }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown, max = 500): string => (typeof v === 'string' ? v.slice(0, max) : '')
let counter = 0
export const newId = (prefix: string): string =>
  `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function normalizeProjects(raw: unknown): ProjectsConfig {
  const r = isRecord(raw) ? raw : {}
  const groups = (Array.isArray(r.groups) ? r.groups : [])
    .filter(isRecord)
    .map((g) => ({
      id: str(g.id, 60) || newId('g-'),
      name: str(g.name, 80).trim() || 'Sem nome',
      folders: [
        ...new Set((Array.isArray(g.folders) ? g.folders : []).map((f) => str(f, 1000)).filter(Boolean)),
      ],
    }))
    .slice(0, 100)
  const commands: Record<string, CustomCommand[]> = {}
  for (const [repo, list] of Object.entries(isRecord(r.commands) ? r.commands : {})) {
    const clean = normalizeCommands(list)
    if (clean.length) commands[repo] = clean
  }
  return { version: 1, groups, commands }
}

export function normalizeCommands(raw: unknown): CustomCommand[] {
  return (Array.isArray(raw) ? raw : [])
    .filter(isRecord)
    .map((c) => ({
      id: str(c.id, 60) || newId('c-'),
      label: str(c.label, 40).trim(),
      command: str(c.command, 500).trim(),
    }))
    .filter((c) => c.label && c.command && !/[\r\n]/.test(c.command))
    .slice(0, 20)
}

/** Lê a saída de `git status --porcelain=v2 --branch`. */
export function parseGitStatus(
  output: string,
): Pick<RepoStatus, 'branch' | 'changed' | 'ahead' | 'behind' | 'upstream'> {
  let branch = ''
  let oid = ''
  let ahead = 0
  let behind = 0
  let upstream = false
  let changed = 0
  for (const line of output.split(/\r?\n/)) {
    if (line.startsWith('# branch.head ')) branch = line.slice(14).trim()
    else if (line.startsWith('# branch.oid ')) oid = line.slice(13).trim()
    else if (line.startsWith('# branch.upstream ')) upstream = true
    else if (line.startsWith('# branch.ab ')) {
      const m = /\+(\d+) -(\d+)/.exec(line)
      if (m) [ahead, behind] = [Number(m[1]), Number(m[2])]
    } else if (/^[12u?] /.test(line)) changed++
  }
  if (branch === '(detached)')
    branch = oid && oid !== '(initial)' ? `solto em ${oid.slice(0, 7)}` : 'sem branch'
  return { branch: branch || 'sem branch', changed, ahead, behind, upstream }
}

/** Nome de script do package.json que pode virar botão (sem nada que o shell interprete). */
export const isSafeScriptName = (name: string): boolean => /^[A-Za-z0-9][\w:.-]{0,60}$/.test(name)

/** Scripts mais úteis primeiro; o resto em ordem alfabética. No máximo 8 botões. */
export function pickScripts(names: string[]): string[] {
  const first = [
    'dev',
    'start',
    'serve',
    'build',
    'test',
    'lint',
    'typecheck',
    'check',
    'format',
    'migrate',
    'deploy',
  ]
  const rank = (n: string): number => {
    const i = first.findIndex((f) => n === f || n.startsWith(`${f}:`))
    return i < 0 ? first.length : i
  }
  return names
    .filter(isSafeScriptName)
    .filter((n) => !/^(pre|post)[a-z]/.test(n) || !names.includes(n.replace(/^(pre|post)/, '')))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .slice(0, 8)
}

/** Primeiro endereço local anunciado na saída de um programa. */
export function localUrlIn(text: string): string | null {
  // eslint-disable-next-line no-control-regex
  const plain = text.replace(/\x1b\[[0-9;]*m/g, '')
  const m = /https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d{2,5}[^\s"'<>)]*/i.exec(plain)
  return m ? m[0].replace(/[.,;]+$/, '') : null
}

export { isLocalHttpUrl as isLocalUrl } from './net'

/* ---------------------------------------------------------------- acessos */

export interface AccessEntry {
  id: string
  /** Cliente (o mesmo nome do grupo de repositórios, quando houver). */
  client: string
  system: string
  environment: string
  /** Usuário ou e-mail de login. Nunca a senha. */
  login: string
  /** Onde a senha está, ex.: "Bitwarden › Acme › AWS prod". */
  where: string
  note: string
  /** AAAA-MM-DD da última conferência. */
  reviewedAt: string
}

export const ACCESS_FIELDS: Array<[keyof AccessEntry, string]> = [
  ['system', 'Sistema'],
  ['environment', 'Ambiente'],
  ['login', 'Login'],
  ['where', 'Onde está a senha'],
  ['note', 'Observação'],
]

export function normalizeAccesses(raw: unknown): AccessEntry[] {
  return (Array.isArray(raw) ? raw : [])
    .filter(isRecord)
    .map((a) => ({
      id: str(a.id, 60) || newId('a-'),
      client: str(a.client, 80).trim(),
      system: str(a.system, 120).trim(),
      environment: str(a.environment, 60).trim(),
      login: str(a.login, 200).trim(),
      where: str(a.where, 300).trim(),
      note: str(a.note, 500).trim(),
      reviewedAt: /^\d{4}-\d{2}-\d{2}$/.test(str(a.reviewedAt)) ? str(a.reviewedAt) : '',
    }))
    .filter((a) => a.system)
    .slice(0, 2000)
}

/**
 * O texto parece um segredo (senha, token, chave)? O mapa de acessos guarda só
 * ONDE a senha está, então um campo assim é recusado. Devolve o motivo ou `null`.
 */
export function looksSecret(text: string): string | null {
  const t = text.trim()
  if (!t) return null
  if (redactSecrets(t).count > 0) return 'parece uma chave ou token'
  if (/\b(senha|password|passwd|pwd|token|secret|segredo|api[ _-]?key|chave)\s*(é|e|:|=)\s*\S{3,}/i.test(t))
    return 'parece trazer a própria senha'
  // Uma "palavra" longa com letras, números e símbolos misturados, sem cara de e-mail, caminho ou endereço.
  for (const word of t.split(/\s+/)) {
    if (
      word.length < 14 ||
      /^[\w.+-]+@[\w.-]+$/.test(word) ||
      /^https?:\/\//i.test(word) ||
      /[\\/›>]/.test(word)
    )
      continue
    const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((re) => re.test(word)).length
    if (classes >= 3 && !/^[A-Za-z]+([-_.][A-Za-z0-9]+)*$/.test(word))
      return 'tem um trecho com cara de senha'
  }
  return null
}

/** Primeiro campo do acesso que parece segredo: [nome do campo, motivo]. */
export function secretFieldIn(entry: Partial<AccessEntry>): [string, string] | null {
  for (const [key, label] of ACCESS_FIELDS) {
    const reason = looksSecret(String(entry[key] ?? ''))
    if (reason) return [label, reason]
  }
  return null
}

const LOOSE_NAME =
  /(^|[^a-z])(pass(word)?s?|senhas?|secrets?|segredos?|credenc[a-z]*|credentials?|tokens?|keys?|chaves?|envs?|db|banco|acessos?|logins?)([^a-z]|$)/i
const LOOSE_EXT = /\.(txt|md|json|csv|env|ya?ml|xlsx?|docx?|pem|key|ppk|kdbx?)$/i

/** Pelo NOME, o arquivo parece guardar senhas ou chaves? (O conteúdo nunca é lido.) */
export function looksLikeCredentialFile(name: string): boolean {
  if (/^\.env(\..+)?$/i.test(name)) return !/\.(example|sample|template|dist)$/i.test(name)
  return LOOSE_EXT.test(name) && LOOSE_NAME.test(name.replace(LOOSE_EXT, ''))
}
