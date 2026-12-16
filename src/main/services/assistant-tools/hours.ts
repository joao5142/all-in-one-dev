import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { BILLING_LABEL, isValidMonth, summarizeMonth, tracksHours } from '../../../shared/hours'
import { entryView, toInput } from '../../../mcp/hours-mcp'
import { gitCommitsInSource } from '../git-repos'
import { monthGaps } from '../../../shared/insights'
import { horasFields, periodo, type ToolContext } from './context'

/** Horas: levantar atividade, resumo, dias sem lançamento e lançamentos, sempre pelo HoursService. */
export function hoursTools(ctx: ToolContext): ToolSet {
  const { hours, repos, claudeCode, gitIdentities, today, run } = ctx
  return {
    horas_levantar_atividade: tool({
      description:
        'Horas: levanta, dia a dia, o que o usuário fez num projeto num período: os commits dele nos repositórios ligados ao projeto e os pedidos que fez ao Claude Code nessas pastas. Use PRIMEIRO para montar os lançamentos do mês; uma chamada cobre o período todo.',
      inputSchema: z.object({ projeto: horasFields.projeto, ...periodo }),
      execute: ({ projeto, desde, ate }) =>
        run(
          'read',
          `Horas · atividade de ${projeto} · ${desde} a ${ate}`,
          async () => {
            const project = await hours.findProject(projeto)
            const linked = repos.filter((r) =>
              project.sources.some((s) => s.toLowerCase() === r.name.toLowerCase()),
            )
            const avisos: string[] = []
            if (linked.length === 0)
              avisos.push(
                `O projeto "${project.name}" não tem repositórios ligados (Horas → Ajustes do projeto → Fontes do assistente). Sem eles não há commits; as sessões do Claude Code foram filtradas pelo nome do projeto.`,
              )
            const dias: Record<string, { commits: string[]; claude: string[] }> = {}
            const dia = (d: string) => (dias[d] ??= { commits: [], claude: [] })
            let totalCommits = 0
            for (const source of linked) {
              try {
                const r = await gitCommitsInSource(source.path, {
                  since: desde,
                  until: ate,
                  identities: gitIdentities,
                })
                totalCommits += r.commits.length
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
                since: desde,
                until: ate,
                insideAny: linked.map((s) => s.path),
                nameHint: linked.length === 0 ? project.name : undefined,
              })
              sessoes = r.sessions
              for (const [d, list] of Object.entries(r.days))
                for (const item of list) dia(d).claude.push(`[${item.pasta}] ${item.pedido}`)
            } else avisos.push('O histórico do Claude Code está desligado nos Ajustes do assistente.')
            return {
              projeto: project.name,
              periodo: `${desde} a ${ate}`,
              fontes: linked.map((s) => s.name),
              avisos,
              dias: Object.keys(dias)
                .sort()
                .map((d) => ({ data: d, ...dias[d] })),
              total: { commits: totalCommits, sessoes_claude_code: sessoes },
            }
          },
          (r) =>
            `${r.dias.length} dias com atividade · ${r.total.commits} commits · ${r.total.sessoes_claude_code} sessões`,
        ),
    }),
    horas_dias_sem_lancamento: tool({
      description:
        'Horas: dias úteis do mês, até hoje, sem nenhum lançamento (em nenhum dos projetos olhados). Pula feriados nacionais; Carnaval e Corpus Christi aparecem com nota. Use para fechar o mês; depois, para os dias que faltam, chame horas_levantar_atividade.',
      inputSchema: z.object({
        mes: z.string().describe('AAAA-MM'),
        projetos: z.array(z.string()).optional().describe('Nomes dos projetos. Omita para todos os ativos.'),
      }),
      execute: ({ mes, projetos }) =>
        run(
          'read',
          `Horas · dias sem lançamento · ${mes}`,
          async () => {
            if (!isValidMonth(mes)) throw new Error('Informe o mês no formato AAAA-MM.')
            const { projects: all } = await hours.getConfig()
            const chosen = projetos?.length
              ? await Promise.all(projetos.map((n) => hours.findProject(n)))
              : all.filter((p) => p.status === 'active')
            const entries = []
            const por_projeto: Array<{ projeto: string; lancamentos: number }> = []
            for (const project of chosen) {
              const list = await hours.getMonth(project.id, mes)
              entries.push(...list)
              por_projeto.push({ projeto: project.name, lancamentos: list.length })
            }
            const gaps = monthGaps(mes, entries, today)
            return {
              mes,
              projetos: por_projeto,
              dias_uteis_ate_hoje: gaps.businessDays,
              dias_com_lancamento: gaps.covered,
              dias_sem_lancamento: gaps.missing.map((m) => (m.note ? `${m.date} (${m.note})` : m.date)),
              feriados_ignorados: gaps.holidays.map((h) => `${h.date} ${h.name}`),
              observacao: 'Feriados estaduais e municipais não são conhecidos pelo app.',
            }
          },
          (r) => `${r.dias_sem_lancamento.length} dias úteis sem lançamento`,
        ),
    }),
    horas_resumo: tool({
      description:
        'Horas: sem argumentos, lista os projetos; com projeto e mês (AAAA-MM), devolve os lançamentos e o resumo.',
      inputSchema: z.object({ projeto: horasFields.projeto.optional(), mes: z.string().optional() }),
      execute: ({ projeto, mes }) =>
        run(
          'read',
          projeto ? `Horas · ${projeto}${mes ? ` · ${mes}` : ''}` : 'Horas · projetos',
          async () => {
            if (!projeto) {
              const { projects } = await hours.getConfig()
              return Promise.all(
                projects.map(async (p) => ({
                  nome: p.name,
                  cliente: p.client,
                  cobranca: BILLING_LABEL[p.billing],
                  guarda_horas: tracksHours(p),
                  meses: (await hours.listMonths(p.id)).map((m) => m.month),
                })),
              )
            }
            if (!isValidMonth(mes)) throw new Error('Informe o mês no formato AAAA-MM.')
            const project = await hours.findProject(projeto)
            const entries = await hours.getMonth(project.id, mes)
            const summary = summarizeMonth(project, entries)
            return {
              projeto: project.name,
              mes,
              dias_trabalhados: summary.workedDays,
              dias_de_ferias: summary.vacationDays,
              lancamentos: entries.map((e) => entryView(e, project)),
            }
          },
          () => 'lido',
        ),
    }),
    horas_adicionar: tool({
      description: 'Horas: registra o que foi feito em um dia (ou período de férias/folga) de um projeto.',
      inputSchema: z.object({
        projeto: horasFields.projeto,
        data: horasFields.data,
        titulo: horasFields.titulo.optional(),
        descricao: horasFields.descricao.optional(),
        horas: horasFields.horas.optional(),
        tipo: horasFields.tipo.optional(),
        data_fim: horasFields.data_fim.optional(),
      }),
      execute: ({ projeto, ...args }) =>
        run(
          'hours',
          `Horas · ${projeto} · ${args.data}`,
          async () => {
            const project = await hours.findProject(projeto)
            return entryView(await hours.addEntry(project.id, toInput(args, project), 'assistant'), project)
          },
          () => 'lançamento criado',
        ),
    }),
    horas_adicionar_dias: tool({
      description:
        'Horas: grava VÁRIOS lançamentos de um projeto numa chamada só (um por dia). Use depois que o usuário confirmar a proposta. Só diga que gravou depois que esta ferramenta voltar sem erro.',
      inputSchema: z.object({
        projeto: horasFields.projeto,
        lancamentos: z
          .array(
            z.object({
              data: horasFields.data,
              titulo: horasFields.titulo,
              descricao: horasFields.descricao.optional(),
              horas: horasFields.horas.optional(),
              tipo: horasFields.tipo.optional(),
            }),
          )
          .min(1)
          .max(62),
      }),
      execute: ({ projeto, lancamentos }) =>
        run(
          'hours',
          `Horas · ${projeto} · ${lancamentos.length} ${lancamentos.length === 1 ? 'dia' : 'dias'}`,
          async () => {
            const project = await hours.findProject(projeto)
            const gravados: Array<Record<string, unknown>> = []
            const erros: string[] = []
            for (const item of lancamentos) {
              try {
                gravados.push(
                  entryView(await hours.addEntry(project.id, toInput(item, project), 'assistant'), project),
                )
              } catch (err) {
                erros.push(`${item.data}: ${err instanceof Error ? err.message : String(err)}`)
              }
            }
            if (gravados.length === 0) throw new Error(`Nada foi gravado. ${erros.join(' · ')}`)
            return { projeto: project.name, gravados: gravados.length, erros, lancamentos: gravados }
          },
          (r) =>
            `${r.gravados} ${r.gravados === 1 ? 'lançamento criado' : 'lançamentos criados'}${r.erros.length ? ` · ${r.erros.length} com erro` : ''}`,
        ),
    }),
    horas_editar: tool({
      description: 'Horas: altera um lançamento existente (só os campos enviados). Use o id de horas_resumo.',
      inputSchema: z.object({
        projeto: horasFields.projeto,
        id: z.string(),
        data: horasFields.data.optional(),
        titulo: horasFields.titulo.optional(),
        descricao: horasFields.descricao.optional(),
        horas: horasFields.horas.optional(),
        tipo: horasFields.tipo.optional(),
        data_fim: horasFields.data_fim.optional(),
      }),
      execute: ({ projeto, id, ...args }) =>
        run(
          'hours',
          `Horas · ${projeto} · ${id}`,
          async () => {
            const project = await hours.findProject(projeto)
            return entryView(
              await hours.updateEntry(project.id, id, toInput(args, project), 'assistant'),
              project,
            )
          },
          () => 'lançamento alterado',
        ),
    }),
    horas_excluir: tool({
      description:
        'Horas: exclui um lançamento. Só use quando o usuário pedir para apagar aquele lançamento.',
      inputSchema: z.object({ projeto: horasFields.projeto, id: z.string() }),
      execute: ({ projeto, id }) =>
        run(
          'delete',
          `Horas · ${projeto} · ${id}`,
          async () => {
            const project = await hours.findProject(projeto)
            await hours.removeEntry(project.id, id)
            return { excluido: id }
          },
          () => 'lançamento excluído',
        ),
    }),
  }
}
