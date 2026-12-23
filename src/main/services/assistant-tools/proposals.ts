import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import {
  BILLING_LABEL as PROPOSAL_BILLING,
  proposalState,
  type Proposal,
  type ProposalStep,
  proposalTotals,
  STATE_LABEL,
} from '../../../shared/proposals'
import { proposalProgress } from '../../../shared/insights'
import { summarizeMonth, tracksHours } from '../../../shared/hours'
import { type ToolContext } from './context'

/** Propostas: resumo, estimado x realizado e rascunho novo (nunca altera uma existente). */
export function proposalTools(ctx: ToolContext): ToolSet {
  const { hours, proposals, today, run, propose } = ctx
  /** Propostas: ler o resumo, comparar com as Horas e criar rascunhos. */
  const proposalTools: ToolSet = !proposals
    ? {}
    : {
        propostas_resumo: tool({
          description:
            'Propostas: lista todas, com situação, valores, horas estimadas, datas e alertas (enviada há muitos dias sem resposta, perto de vencer, expirada).',
          inputSchema: z.object({}),
          execute: () =>
            run(
              'read',
              'Propostas · resumo',
              async () => {
                const { proposals: list } = await proposals.load()
                const { projects: hp } = await hours.getConfig()
                const days = (from: string, to: string) =>
                  Math.round((Date.parse(`${to}T12:00:00`) - Date.parse(`${from}T12:00:00`)) / 86_400_000)
                return list.map((p) => {
                  const state = proposalState(p, today)
                  const totals = proposalTotals(p)
                  const alertas: string[] = []
                  if (p.status === 'sent') {
                    const since = days(p.issuedAt, today)
                    if (since >= 7) alertas.push(`enviada há ${since} dias, sem resposta registrada`)
                    if (p.validUntil) {
                      const left = days(today, p.validUntil)
                      if (left < 0) alertas.push(`venceu há ${-left} dias`)
                      else if (left <= 7) alertas.push(`vence em ${left} dias`)
                    }
                  }
                  return {
                    numero: p.number,
                    titulo: p.title,
                    cliente: p.client,
                    situacao: STATE_LABEL[state],
                    cobranca: PROPOSAL_BILLING[p.billing],
                    horas_estimadas: totals.hours,
                    total: totals.total,
                    emitida: p.issuedAt,
                    validade: p.validUntil || null,
                    aprovada: p.approvedAt || null,
                    projeto_nas_horas: hp.find((x) => x.id === p.hoursProjectId)?.name ?? null,
                    alertas,
                  }
                })
              },
              (r) => `${r.length} propostas`,
            ),
        }),
        propostas_horas_realizadas: tool({
          description:
            'Propostas: compara as horas estimadas de cada proposta aprovada com as horas lançadas no projeto das Horas ligado a ela (aviso a partir de 80%). Opcional: o número de uma proposta.',
          inputSchema: z.object({
            numero: z.string().optional().describe('Ex.: "2026-014". Omita para todas.'),
          }),
          execute: ({ numero }) =>
            run(
              'read',
              numero ? `Propostas · ${numero} · horas realizadas` : 'Propostas · horas realizadas',
              async () => {
                const { proposals: list } = await proposals.load()
                const { projects: hp } = await hours.getConfig()
                const chosen = list.filter((p) =>
                  numero ? p.number === numero.trim() : p.status === 'approved',
                )
                if (numero && chosen.length === 0) throw new Error(`Proposta ${numero} não encontrada.`)
                const resultado = []
                const sem_projeto: string[] = []
                for (const p of chosen) {
                  const project = hp.find((x) => x.id === p.hoursProjectId)
                  if (!project) {
                    sem_projeto.push(`${p.number} ${p.title}`)
                    continue
                  }
                  let minutes = 0
                  const meses: Array<{ mes: string; horas: number }> = []
                  for (const { month } of await hours.listMonths(project.id)) {
                    const m = summarizeMonth(
                      { ...project, trackHours: true },
                      await hours.getMonth(project.id, month),
                    )
                    minutes += m.minutes
                    if (m.minutes > 0)
                      meses.push({ mes: month, horas: Math.round((m.minutes / 60) * 10) / 10 })
                  }
                  const progress = proposalProgress(p, minutes)
                  resultado.push({
                    ...progress,
                    projeto_nas_horas: project.name,
                    guarda_horas: tracksHours(project),
                    por_mes: meses,
                  })
                }
                return {
                  resultado,
                  sem_projeto_nas_horas: sem_projeto,
                  observacao:
                    'As horas lançadas não são separadas por etapa: a comparação é do total da proposta.',
                }
              },
              (r) => `${r.resultado.length} propostas comparadas`,
            ),
        }),
        propostas_criar_rascunho: tool({
          description:
            'Propostas: cria um RASCUNHO novo (nunca altera uma proposta existente). Só use depois que o usuário confirmar o conteúdo. O número é dado pelo app.',
          inputSchema: z.object({
            titulo: z.string(),
            cliente: z.string(),
            contato: z.string().optional().describe('A quem vai, ex.: "A/C: Financeiro".'),
            cobranca: z.enum(['por_hora', 'valor_fixo', 'por_etapa']),
            valor_hora: z.number().optional(),
            valor_fixo: z.number().optional(),
            etapas: z
              .array(
                z.object({
                  titulo: z.string(),
                  descricao: z.string().optional(),
                  horas: z.number().optional(),
                  valor: z.number().optional().describe('Só em "por_etapa".'),
                }),
              )
              .min(1)
              .max(30),
            contexto: z.string().optional().describe('O problema do cliente, em 2 a 5 frases.'),
            fora_do_escopo: z.array(z.string()).optional(),
            condicoes: z.array(z.string()).optional(),
            prazo_semanas: z.number().optional(),
            entrada_percentual: z.number().optional(),
          }),
          execute: (a) =>
            run(
              'propose',
              `Propostas · rascunho “${a.titulo}”`,
              async () => {
                const steps: ProposalStep[] = a.etapas.map((e, i) => ({
                  id: `s-${Date.now().toString(36)}${i}`,
                  title: e.titulo,
                  description: e.descricao ?? '',
                  hours: e.horas ?? null,
                  amount: a.cobranca === 'por_etapa' ? (e.valor ?? null) : null,
                }))
                const draft: Partial<Proposal> = {
                  title: a.titulo,
                  client: a.cliente,
                  contact: a.contato ?? '',
                  billing:
                    a.cobranca === 'valor_fixo' ? 'fixed' : a.cobranca === 'por_etapa' ? 'steps' : 'hourly',
                  ...(a.valor_hora !== undefined ? { hourlyRate: a.valor_hora } : {}),
                  fixedAmount: a.valor_fixo ?? null,
                  steps,
                  context: a.contexto ?? '',
                  outOfScope: (a.fora_do_escopo ?? []).join('\n'),
                  ...(a.condicoes?.length ? { terms: a.condicoes.join('\n') } : {}),
                  weeks: a.prazo_semanas ?? null,
                  entryPercent: a.entrada_percentual ?? 0,
                }
                const cobranca = { por_hora: 'por hora', valor_fixo: 'valor fixo', por_etapa: 'por etapa' }[
                  a.cobranca
                ]
                return propose(
                  {
                    title: 'Criar rascunho de proposta',
                    subtitle: `${a.cliente} · ${cobranca}`,
                    action: 'Criar rascunho',
                    preview: {
                      type: 'list',
                      items: [
                        { label: a.titulo, detail: a.cliente },
                        ...a.etapas.map((e) => ({
                          label: e.titulo,
                          detail: [e.horas ? `${e.horas} h` : '', e.valor ? `R$ ${e.valor}` : '']
                            .filter(Boolean)
                            .join(' · '),
                        })),
                      ],
                    },
                    open: { type: 'proposals' },
                  },
                  async () => {
                    const p = await proposals.addDraft(draft)
                    const t = proposalTotals(p)
                    return {
                      summary: `Rascunho ${p.number} criado${t.hours ? ` · ${t.hours} h` : ''}`,
                      open: { type: 'proposals' },
                    }
                  },
                )
              },
              () => 'cartão para aprovar',
            ),
        }),
      }
  return proposalTools
}
