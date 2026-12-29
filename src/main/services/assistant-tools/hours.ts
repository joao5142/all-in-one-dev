import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import {
  BILLING_LABEL,
  applyEntryInput,
  formatDuration,
  isValidDate,
  isValidMonth,
  monthOf,
  shiftMonth,
  summarizeMonth,
  tracksHours,
  type HoursEntry,
  type HoursProject,
} from '../../../shared/hours'
import { lineDiff, type HoursRow } from '../../../shared/assistant'
import { entryView, toInput } from '../../../mcp/hours-mcp'
import { collectActivity } from '../hours-activity'
import { coveredDates, monthGaps, openBusinessDays } from '../../../shared/insights'
import { horasFields, periodo, type ToolContext } from './context'

/** Horas: levantar atividade, resumo, dias sem lançamento e lançamentos, sempre pelo HoursService. */
export function hoursTools(ctx: ToolContext): ToolSet {
  const { hours, repos, claudeCode, gitIdentities, today, run, propose } = ctx
  return {
    horas_levantar_atividade: tool({
      description:
        'Horas: levanta, dia a dia, o que o usuário fez num projeto num período: os commits dele nos repositórios ligados ao projeto (por repositório, com título, detalhe e arquivos alterados) e os pedidos que fez ao Claude Code nessas pastas. Devolve em "dias" só os dias que AINDA NÃO têm lançamento (o que falta lançar); os que já têm vêm só como datas em dias_ja_lancados. Use PRIMEIRO para montar os lançamentos; uma chamada cobre o período todo.',
      inputSchema: z.object({
        projeto: horasFields.projeto,
        ...periodo,
        incluir_lancados: z
          .boolean()
          .optional()
          .describe(
            'true só quando o usuário pedir para rever ou resumir dias que JÁ têm lançamento. Sem isso voltam só os dias que faltam lançar.',
          ),
      }),
      execute: ({ projeto, desde, ate, incluir_lancados }) =>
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
            const done = await enteredDates(project.id, desde, ate)
            const all = r.dias.map(({ data, repositorios, claude }) => ({ data, repositorios, claude }))
            const pending = all.filter((d) => !done.has(d.data))
            const already = all.filter((d) => done.has(d.data)).map((d) => d.data)
            const idle =
              isValidDate(desde) && isValidDate(ate)
                ? openBusinessDays(desde, ate, today, new Set([...done, ...all.map((d) => d.data)]))
                : []
            return {
              projeto: project.name,
              periodo: `${desde} a ${ate}`,
              fontes: r.fontes,
              avisos: r.avisos,
              dias_a_lancar: pending.length,
              dias: incluir_lancados ? all.map((d) => ({ ...d, ja_lancado: done.has(d.data) })) : pending,
              ...(already.length > 0 ? { dias_ja_lancados: already } : {}),
              ...(idle.length > 0 ? { dias_uteis_sem_lancamento_nem_atividade: idle } : {}),
              total: r.total,
              ...(already.length > 0 && !incluir_lancados
                ? {
                    leitura:
                      '"dias" traz só os dias com atividade que ainda NÃO têm lançamento neste projeto: é o que falta lançar. Os de dias_ja_lancados já estão lançados e ficaram de fora: não liste nem proponha de novo. Para rever a atividade deles, chame com incluir_lancados=true.',
                  }
                : {}),
              ...(idle.length > 0
                ? {
                    sem_atividade:
                      'Em dias_uteis_sem_lancamento_nem_atividade não há commits nem sessões: não invente nem proponha lançamento para eles. Avise o usuário em uma frase (pode ter sido trabalho sem commit, folga ou férias).',
                  }
                : {}),
              ...(r.dias.length === 0
                ? {
                    resultado:
                      'Nada encontrado no período. Diga isso ao usuário e mostre os avisos; não invente atividades. Sugira ligar os repositórios do projeto em Horas → Ajustes do projeto → Fontes do assistente.',
                  }
                : pending.length === 0 && !incluir_lancados
                  ? {
                      resultado:
                        'Todos os dias com atividade no período já têm lançamento: não há o que lançar. Diga isso ao usuário.',
                    }
                  : {}),
            }
          },
          (r) => {
            const lancados = r.dias_ja_lancados?.length ?? 0
            return [
              `${r.dias_a_lancar} ${r.dias_a_lancar === 1 ? 'dia' : 'dias'} com atividade sem lançamento`,
              ...(lancados > 0 ? [`${lancados} já ${lancados === 1 ? 'lançado' : 'lançados'}`] : []),
              `${r.total.commits} commits`,
              `${r.total.sessoes_claude_code} sessões`,
            ].join(' · ')
          },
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
        'Horas: propõe VÁRIOS lançamentos de um projeto num cartão só (um por dia). O usuário revisa e clica em "Gravar"; nada é gravado antes disso. Mande só os dias que faltam: dia que já tem lançamento e dia sem atividade ficam fora do cartão (a resposta diz quais).',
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
          () => proposeAdd(projeto, lancamentos, true),
          (r) =>
            r.fora_do_cartao
              ? `cartão para aprovar · ${r.fora_do_cartao.length} fora (já lançado ou sem atividade)`
              : 'cartão para aprovar',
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

  /** Dias corridos do período que já têm lançamento neste projeto (um período de férias cobre cada dia). */
  async function enteredDates(projectId: string, since: string, until: string): Promise<Set<string>> {
    if (!isValidDate(since) || !isValidDate(until) || since > until) return new Set()
    const entries: HoursEntry[] = []
    for (
      let month = monthOf(since), n = 0;
      month <= monthOf(until) && n < 36;
      month = shiftMonth(month, 1), n++
    )
      entries.push(...(await hours.getMonth(projectId, month)))
    return coveredDates(entries)
  }

  /**
   * Confere cada dia (o mesmo leitor da tela) e monta o cartão; grava tudo só no clique.
   * Com `onlyNew` (vários dias de uma vez), o que já tem lançamento no projeto e o "dia sem
   * atividade" que o modelo às vezes inclui saem do cartão, e o modelo fica sabendo quais.
   */
  async function proposeAdd(projeto: string, all: Array<Parameters<typeof toInput>[0]>, onlyNew = false) {
    const project = await hours.findProject(projeto)
    const skipped: string[] = []
    let items = all
    if (onlyNew) {
      const dates = all
        .map((i) => i.data)
        .filter((d): d is string => isValidDate(d))
        .sort()
      const done = dates.length > 0 ? await enteredDates(project.id, dates[0], dates.at(-1)!) : new Set()
      items = all.filter((item) => {
        const date = String(item.data)
        if ((item.tipo ?? 'trabalho') === 'trabalho' && NO_ACTIVITY.test(plainTitle(item.titulo)))
          skipped.push(`${date}: sem atividade`)
        else if (done.has(date)) skipped.push(`${date}: já tem lançamento`)
        else return true
        return false
      })
      if (items.length === 0)
        throw new Error(
          `Nada novo para lançar (${skipped.join('; ')}). Dia que já tem lançamento não entra de novo: para mudar um, use horas_editar com o id de horas_resumo; para um segundo lançamento no mesmo dia, horas_adicionar. Dia sem atividade fica de fora. Diga isso ao usuário.`,
        )
    }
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
    const reply = propose(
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
    return {
      ...reply,
      ...(skipped.length > 0
        ? {
            fora_do_cartao: skipped,
            avise: 'Diga ao usuário, em uma frase, quais dias ficaram fora do cartão e por quê.',
          }
        : {}),
    }
  }
}

const plainTitle = (text: unknown): string =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
/** "Dia sem atividades registradas", "Sem commits", "Nenhuma atividade": não é um lançamento de trabalho. */
const NO_ACTIVITY =
  /^(dia )?(sem|nenhum|nenhuma) (atividades?|registros?|lancamentos?|commits?|trabalhos?|movimentacao)\b|^nao houve (atividades?|trabalho|commits?)\b|^(nada|n\/a|-+)$/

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
