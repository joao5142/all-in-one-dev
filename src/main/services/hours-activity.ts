import type { HoursProject } from '../../shared/hours'
import type { ClaudeCodeReader } from './claude-code-reader'
import { gitCommitsInSource } from './git-repos'

export interface ActivitySource {
  name: string
  path: string
}

export interface DayActivity {
  data: string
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
  const porFonte: ProjectActivity['porFonte'] = []
  let totalCommits = 0
  for (const source of linked) {
    try {
      const r = await gitCommitsInSource(source.path, {
        since,
        until,
        identities: options.gitIdentities,
      })
      totalCommits += r.commits.length
      porFonte.push({ name: source.name, commits: r.commits.length })
      if (r.commits.length === 0 && r.authors.length > 0)
        avisos.push(
          `[${source.name}] nenhum commit seu no período (procurado como: ${r.identities.join(', ') || 'nada configurado'}). Autores que aparecem: ${r.authors
            .slice(0, 6)
            .map((a) => `${a.author} <${a.email}> (${a.commits})`)
            .join(
              ', ',
            )}. Se algum for você, diga ao usuário para adicioná-lo em Ajustes do assistente → Você no git.`,
        )
      for (const c of r.commits) dia(c.date).commits.push(`[${c.repo}] ${c.message.split('\n')[0]}`)
      if (r.failed.length > 0) avisos.push(`git falhou em: ${r.failed.join(', ')}.`)
    } catch (err) {
      avisos.push(`[${source.name}] ${err instanceof Error ? err.message : String(err)}`)
    }
  }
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
      .map((d) => ({ data: d, ...dias[d] })),
    porFonte,
    total: { commits: totalCommits, sessoes_claude_code: sessoes },
  }
}
