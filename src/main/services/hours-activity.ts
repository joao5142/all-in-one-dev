import type { HoursProject } from '../../shared/hours'
import type { ClaudeCodeReader } from './claude-code-reader'
import { gitCommitsInSource, type RepoCommit } from './git-repos'

export interface ActivitySource {
  name: string
  path: string
}

export interface CommitDetail {
  titulo: string
  /** Corpo do commit, sem assinaturas. */
  detalhe?: string
  arquivos?: string[]
}

export interface DayActivity {
  data: string
  /** Os mesmos commits de `commits`, por repositório e com o que cada um explica. */
  repositorios: Array<{ repo: string; commits: CommitDetail[] }>
  commits: string[]
  claude: string[]
}

export interface ProjectActivity {
  fontes: string[]
  avisos: string[]
  dias: DayActivity[]
  /** Commits por fonte (só as que deram certo). */
  porFonte: Array<{ name: string; commits: number }>
  total: { commits: number; sessoes_claude_code: number }
}

const TRAILER = /^(co-authored-by|signed-off-by|reviewed-by|generated with|change-id)\b/i
/** Arquivos que mudam junto e não dizem o que foi feito. */
const NOISE_FILE =
  /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|composer\.lock)$|\.(map|snap|min\.js)$/i
const MAX_FILES = 5
/** Período grande: o detalhe sai antes que o levantamento fique maior do que o modelo aguenta. */
const DETAIL_LIMIT = 250
const FILES_LIMIT = 150

const titleOf = (c: RepoCommit): string => c.message.split('\n')[0].trim()

/** O mesmo commit em dois clones, ou reaplicado em outra branch, conta uma vez só. */
export function uniqueCommits(commits: RepoCommit[]): RepoCommit[] {
  const seen = new Set<string>()
  return commits.filter((c) => {
    const keys = [`h:${c.hash}:${titleOf(c)}`, `t:${c.repo}:${c.date}:${titleOf(c).toLowerCase()}`]
    const repeated = keys.some((k) => seen.has(k))
    // Marca também o que saiu: a cópia dele em outro clone tem o mesmo hash.
    keys.forEach((k) => seen.add(k))
    return !repeated
  })
}

function detailOf(c: RepoCommit, total: number): CommitDetail {
  const body = c.message
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => l && !TRAILER.test(l))
    .join(' ')
  const files = (c.files ?? []).filter((f) => !NOISE_FILE.test(f))
  const shown = files.slice(0, MAX_FILES)
  if (files.length > shown.length) shown.push(`+${files.length - shown.length} arquivos`)
  return {
    titulo: titleOf(c),
    ...(body && total <= DETAIL_LIMIT ? { detalhe: body.slice(0, 240) } : {}),
    ...(shown.length && total <= FILES_LIMIT ? { arquivos: shown } : {}),
  }
}

/**
 * O que o usuário fez num projeto, dia a dia: os commits dele nos repositórios ligados e
 * os pedidos que fez ao Claude Code nessas pastas. Só lê: nada aqui grava ou executa.
 */
export async function collectActivity(options: {
  project: HoursProject
  repos: ActivitySource[]
  claudeCode: ClaudeCodeReader | null
  gitIdentities?: string[]
  since: string
  until: string
}): Promise<ProjectActivity> {
  const { project, claudeCode, since, until } = options
  const linked = options.repos.filter((r) =>
    project.sources.some((s) => s.toLowerCase() === r.name.toLowerCase()),
  )
  const avisos: string[] = []
  if (linked.length === 0)
    avisos.push(
      `O projeto "${project.name}" não tem repositórios ligados (Horas → Ajustes do projeto → Fontes do assistente). Sem eles não há commits; as sessões do Claude Code foram filtradas pelo nome do projeto.`,
    )
  const dias: Record<string, { commits: string[]; claude: string[] }> = {}
  const dia = (d: string) => (dias[d] ??= { commits: [], claude: [] })
  let all: RepoCommit[] = []
  const porFonte: ProjectActivity['porFonte'] = []
  for (const source of linked) {
    try {
      const r = await gitCommitsInSource(source.path, {
        since,
        until,
        identities: options.gitIdentities,
        files: true,
      })
      const before = all.length
      all = uniqueCommits([...all, ...r.commits])
      porFonte.push({ name: source.name, commits: all.length - before })
      if (r.commits.length === 0 && r.authors.length > 0)
        avisos.push(
          `[${source.name}] nenhum commit seu no período (procurado como: ${r.identities.join(', ') || 'nada configurado'}). Autores que aparecem: ${r.authors
            .slice(0, 6)
            .map((a) => `${a.author} <${a.email}> (${a.commits})`)
            .join(
              ', ',
            )}. Se algum for você, diga ao usuário para adicioná-lo em Ajustes do assistente → Você no git.`,
        )
      if (r.failed.length > 0) avisos.push(`git falhou em: ${r.failed.join(', ')}.`)
    } catch (err) {
      avisos.push(`[${source.name}] ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  for (const c of all) dia(c.date).commits.push(`[${c.repo}] ${titleOf(c)}`)
  let sessoes = 0
  if (claudeCode) {
    const r = await claudeCode.requestsByDay({
      since,
      until,
      insideAny: linked.map((s) => s.path),
      nameHint: linked.length === 0 ? project.name : undefined,
    })
    sessoes = r.sessions
    for (const [d, list] of Object.entries(r.days))
      for (const item of list) dia(d).claude.push(`[${item.pasta}] ${item.pedido}`)
  } else avisos.push('O histórico do Claude Code está desligado nos Ajustes do assistente.')
  return {
    fontes: linked.map((s) => s.name),
    avisos,
    dias: Object.keys(dias)
      .sort()
      .map((d) => ({ data: d, repositorios: byRepo(all, d), ...dias[d] })),
    porFonte,
    total: { commits: all.length, sessoes_claude_code: sessoes },
  }
}

/** Commits de um dia por repositório, do primeiro ao último do dia (o git lista ao contrário). */
function byRepo(all: RepoCommit[], date: string): DayActivity['repositorios'] {
  const repos = new Map<string, CommitDetail[]>()
  for (const c of all.filter((x) => x.date === date).reverse()) {
    const list = repos.get(c.repo) ?? []
    list.push(detailOf(c, all.length))
    repos.set(c.repo, list)
  }
  return [...repos].map(([repo, commits]) => ({ repo, commits })).sort((a, b) => a.repo.localeCompare(b.repo))
}
