import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import {
  BILLING_LABEL,
  applyEntryInput,
  formatDuration,
  isValidMonth,
  summarizeMonth,
  tracksHours,
  type HoursEntry,
  type HoursProject,
} from '../../../shared/hours'
import { lineDiff, type HoursRow } from '../../../shared/assistant'
import { entryView, toInput } from '../../../mcp/hours-mcp'
import { collectActivity } from '../hours-activity'
import { monthGaps } from '../../../shared/insights'
import { horasFields, periodo, type ToolContext } from './context'

/** Horas: levantar atividade, resumo, dias sem lançamento e lançamentos, sempre pelo HoursService. */
export function hoursTools(ctx: ToolContext): ToolSet {
  const { hours, repos, claudeCode, gitIdentities, today, run, propose } = ctx
  return {
    horas_levantar_atividade: tool({
      description:
        'Horas: levanta, dia a dia, o que o usuário fez num projeto num período: os commits dele nos repositórios ligados ao projeto (por repositório, com título, detalhe e arquivos alterados) e os pedidos que fez ao Claude Code nessas pastas. Use PRIMEIRO para montar os lançamentos do mês; uma chamada cobre o período todo.',
      inputSchema: z.object({ projeto: horasFields.projeto, ...periodo }),
      execute: ({ projeto, desde, ate }) =>
        run(
          'read',
          `Horas · atividade de ${projeto} · ${desde} a ${ate}`,
          async () => {
            const project = await hours.findProject(projeto)
            const r = await collectActivity({
              project,
              repos,
              claudeCode: claudeCode ?? null,
              gitIdentities,
              since: desde,
              until: ate,
            })
            return {
              projeto: project.name,
              periodo: `${desde} a ${ate}`,
              fontes: r.fontes,
              avisos: r.avisos,
              dias: r.dias.map(({ data, repositorios, claude }) => ({ data, repositorios, claude })),
              total: r.total,
              ...(r.dias.length === 0
                ? {
                    resultado:
                      'Nada encontrado no período. Diga isso ao usuário e mostre os avisos; não invente atividades. Sugira ligar os repositórios do projeto em Horas → Ajustes do projeto → Fontes do assistente.',
                  }
                : {}),
            }
          },
          (r) =>
            `${r.dias.length} ${r.dias.length === 1 ? 'dia' : 'dias'} com atividade · ${r.total.commits} commits · ${r.total.sessoes_claude_code} sessões`,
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
      description:
        'Horas: propõe registrar o que foi feito em um dia (ou período de férias/folga). Vira um cartão que o usuário aprova.',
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
          'propose',
          `Horas · ${projeto} · ${args.data}`,
          () => proposeAdd(projeto, [args]),
          () => 'cartão para aprovar',
        ),
    }),
    horas_adicionar_dias: tool({
      description:
        'Horas: propõe VÁRIOS lançamentos de um projeto num cartão só (um por dia). O usuário revisa e clica em "Gravar"; nada é gravado antes disso.',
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
          'propose',
          `Horas · ${projeto} · ${lancamentos.length} ${lancamentos.length === 1 ? 'dia' : 'dias'}`,
          () => proposeAdd(projeto, lancamentos),
          () => 'cartão para aprovar',
        ),
    }),
    horas_editar: tool({
      description:
        'Horas: propõe alterar um lançamento existente (só os campos enviados). Use o id de horas_resumo. Vira um cartão com o antes e depois.',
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
          'propose',
          `Horas · ${projeto} · ${id}`,
          async () => {
            const project = await hours.findProject(projeto)
            const current = await findEntry(project.id, id)
            const input = toInput(args, project)
            const next = applyEntryInput(input, 'assistant', current)
            const view = (e: HoursEntry) =>
              [
                `${e.date}${e.endDate ? ` a ${e.endDate}` : ''}${tracksHours(project) && e.minutes ? ` · ${formatDuration(e.minutes)}` : ''}`,
                e.title,
                e.details,
              ]
                .filter(Boolean)
                .join('\n')
            return propose(
              {
                title: `Editar lançamento · ${project.name}`,
                subtitle: `${dayLabel(current.date)} · o resto fica igual`,
                action: 'Aplicar mudanças',
                preview: {
                  type: 'diff',
                  path: `Horas · ${project.name}`,
                  lines: lineDiff(view(current), view(next)),
                },
                open: { type: 'hours' },
              },
              async () => {
                await hours.updateEntry(project.id, id, input, 'assistant')
                return {
                  summary: `Lançamento de ${dayLabel(next.date)} alterado em ${project.name}`,
                  open: { type: 'hours' },
                  undo: async () => {
                    await hours.updateEntry(project.id, id, entryFields(current), 'assistant')
                    return 'O lançamento voltou ao que era'
                  },
                }
              },
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    horas_excluir: tool({
      description:
        'Horas: propõe excluir um lançamento. Só use quando o usuário pedir para apagar aquele lançamento.',
      inputSchema: z.object({ projeto: horasFields.projeto, id: z.string() }),
      execute: ({ projeto, id }) =>
        run(
          'propose',
          `Horas · ${projeto} · ${id}`,
          async () => {
            const project = await hours.findProject(projeto)
            const current = await findEntry(project.id, id)
            return propose(
              {
                title: `Excluir lançamento · ${project.name}`,
                action: 'Excluir',
                danger: true,
                preview: { type: 'hours', rows: [row(current, project)] },
                open: { type: 'hours' },
              },
              async () => {
                await hours.removeEntry(project.id, id)
                return {
                  summary: `Lançamento de ${dayLabel(current.date)} excluído de ${project.name}`,
                  undo: async () => {
                    await hours.addEntry(project.id, entryFields(current), current.origin)
                    return 'O lançamento voltou'
                  },
                }
              },
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
  }

  /** Procura um lançamento pelo id em todos os meses do projeto. */
  async function findEntry(projectId: string, id: string): Promise<HoursEntry> {
    for (const { month } of await hours.listMonths(projectId)) {
      const found = (await hours.getMonth(projectId, month)).find((e) => e.id === id)
      if (found) return found
    }
    throw new Error('Lançamento não encontrado. Use o id que horas_resumo devolve.')
  }

  /** Confere cada dia (o mesmo leitor da tela) e monta o cartão; grava tudo só no clique. */
  async function proposeAdd(projeto: string, items: Array<Parameters<typeof toInput>[0]>) {
    const project = await hours.findProject(projeto)
    const inputs = items.map((item) => toInput(item, project))
    const entries = inputs.map((input, i) => {
      try {
        return applyEntryInput(input, 'assistant')
      } catch (err) {
        throw new Error(`${items[i].data}: ${err instanceof Error ? err.message : String(err)}`, {
          cause: err,
        })
      }
    })
    const minutes = entries.reduce((sum, e) => sum + (e.kind === 'work' ? (e.minutes ?? 0) : 0), 0)
    const n = entries.length
    const days = `${n} ${n === 1 ? 'dia' : 'dias'}`
    const first = entries.map((e) => e.date).sort()[0]
    const last = entries
      .map((e) => e.endDate ?? e.date)
      .sort()
      .at(-1)!
    return propose(
      {
        title: `Lançar nas Horas · ${project.name}`,
        subtitle: [
          first === last ? dayLabel(first) : `${dayLabel(first)} a ${dayLabel(last)}`,
          days,
          tracksHours(project) && minutes > 0 ? formatDuration(minutes) : '',
        ]
          .filter(Boolean)
          .join(' · '),
        action: n === 1 ? 'Gravar' : `Gravar ${days}`,
        preview: { type: 'hours', rows: entries.map((e) => row(e, project)) },
        open: { type: 'hours' },
      },
      async () => {
        const created: string[] = []
        const errors: string[] = []
        for (const [i, input] of inputs.entries()) {
          try {
            created.push((await hours.addEntry(project.id, input, 'assistant')).id)
          } catch (err) {
            errors.push(`${entries[i].date}: ${err instanceof Error ? err.message : String(err)}`)
          }
        }
        if (created.length === 0) throw new Error(`Nada foi gravado. ${errors.join(' · ')}`)
        return {
          summary: `${created.length} ${created.length === 1 ? 'lançamento gravado' : 'lançamentos gravados'} em ${project.name}${errors.length ? ` · ${errors.length} com erro: ${errors.join(' · ')}` : ''}`,
          open: { type: 'hours' },
          undo: async () => {
            for (const id of created) await hours.removeEntry(project.id, id).catch(() => undefined)
            return `${created.length === 1 ? 'Lançamento retirado' : 'Lançamentos retirados'} de ${project.name}`
          },
        }
      },
    )
  }
}

const WEEKDAY = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** "2026-12-15" → "ter 15/12". */
function dayLabel(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return `${WEEKDAY[new Date(y, m - 1, d).getDay()]} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`
}

const KIND_PT: Record<string, string> = { work: 'trabalho', vacation: 'férias', off: 'folga' }

function row(e: HoursEntry, project: HoursProject): HoursRow {
  return {
    data: e.endDate ? `${dayLabel(e.date)} a ${dayLabel(e.endDate)}` : dayLabel(e.date),
    horas: tracksHours(project) && e.minutes ? formatDuration(e.minutes) : null,
    titulo: e.title || KIND_PT[e.kind] || '',
    ...(e.details ? { descricao: e.details } : {}),
    ...(e.kind !== 'work' ? { tipo: KIND_PT[e.kind] ?? e.kind } : {}),
  }
}

/** Os campos de um lançamento no formato de entrada (para desfazer). */
function entryFields(e: HoursEntry): Record<string, unknown> {
  return {
    date: e.date,
    endDate: e.endDate ?? null,
    kind: e.kind,
    title: e.title,
    details: e.details,
    minutes: e.minutes,
    detailsInPdf: e.detailsInPdf,
  }
}
