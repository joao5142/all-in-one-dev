import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { gitCommitsInSource } from '../git-repos'
import { isValidDate } from '../../../shared/hours'
import { previousWorkday } from '../../../shared/insights'
import type { ToolContext } from './context'

/** Projetos: estado do git e standup. Nada é rodado nem alterado. */
export function projectTools(ctx: ToolContext): ToolSet {
  const { gitIdentities, projects, today, run } = ctx
  /** Projetos: estado do git e commits dos repositórios cadastrados. Nada é rodado nem alterado. */
  const projectTools: ToolSet = !projects
    ? {}
    : {
        projetos_estado: tool({
          description:
            'Projetos: estado de todos os repositórios cadastrados na tela de Projetos, por cliente: branch, arquivos alterados sem commit, commits para enviar ou puxar, último commit e há quantos dias está parado.',
          inputSchema: z.object({}),
          execute: () =>
            run(
              'read',
              'Projetos · estado dos repositórios',
              async () => {
                const config = await projects.config()
                const repos = await projects.scan()
                const client = (id: string) => config.groups.find((g) => g.id === id)?.name ?? '—'
                return repos.map((r) => ({
                  cliente: client(r.groupId),
                  repositorio: r.name,
                  branch: r.branch,
                  alterados_sem_commit: r.changed,
                  para_enviar: r.upstream ? r.ahead : null,
                  para_puxar: r.upstream ? r.behind : null,
                  tem_remota: r.upstream,
                  ultimo_commit: r.lastCommit,
                  dias_parado: r.lastCommit
                    ? Math.floor((Date.now() - new Date(r.lastCommit.date).getTime()) / 86_400_000)
                    : null,
                  erro: r.error,
                }))
              },
              (r) => `${r.length} repositórios`,
            ),
        }),
        projetos_standup: tool({
          description:
            'Projetos: o que o usuário fez em cada repositório cadastrado num período (commits dele) e o que está em andamento (alterações sem commit). Sem datas: do último dia útil até hoje. Use para o standup ou um resumo da semana.',
          inputSchema: z.object({
            desde: z.string().optional().describe('AAAA-MM-DD'),
            ate: z.string().optional().describe('AAAA-MM-DD'),
          }),
          execute: ({ desde, ate }) => {
            const since = desde && isValidDate(desde) ? desde : previousWorkday(today)
            const until = ate && isValidDate(ate) ? ate : today
            return run(
              'read',
              `Projetos · standup ${since} a ${until}`,
              async () => {
                const config = await projects.config()
                const status = await projects.scan()
                const feito: Array<{
                  cliente: string
                  repositorio: string
                  commits: Array<{ data: string; mensagem: string }>
                }> = []
                const avisos: string[] = []
                for (const group of config.groups) {
                  for (const folder of group.folders) {
                    try {
                      const r = await gitCommitsInSource(folder, { since, until, identities: gitIdentities })
                      const byRepo = new Map<string, Array<{ data: string; mensagem: string }>>()
                      for (const c of r.commits) {
                        const list = byRepo.get(c.repo) ?? []
                        list.push({ data: c.date, mensagem: c.message.split('\n')[0] })
                        byRepo.set(c.repo, list)
                      }
                      for (const [repositorio, commits] of byRepo)
                        feito.push({ cliente: group.name, repositorio, commits })
                      if (r.failed.length) avisos.push(`git falhou em: ${r.failed.join(', ')}`)
                    } catch (err) {
                      avisos.push(`${group.name}: ${err instanceof Error ? err.message : String(err)}`)
                    }
                  }
                }
                if (config.groups.length === 0)
                  avisos.push('Nenhum repositório cadastrado na tela de Projetos.')
                return {
                  periodo: `${since} a ${until}`,
                  feito,
                  em_andamento: status
                    .filter((r) => r.changed > 0)
                    .map((r) => ({
                      cliente: config.groups.find((g) => g.id === r.groupId)?.name ?? '—',
                      repositorio: r.name,
                      branch: r.branch,
                      alterados_sem_commit: r.changed,
                    })),
                  avisos,
                }
              },
              (r) =>
                `${r.feito.reduce((n, x) => n + x.commits.length, 0)} commits em ${r.feito.length} repositórios`,
            )
          },
        }),
      }
  return projectTools
}
