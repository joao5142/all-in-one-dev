import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import type { HoursService } from '../main/services/hours-service'
import {
  AUTHOR_LABEL,
  BILLING_LABEL,
  formatDuration,
  formatMoney,
  isValidMonth,
  summarizeMonth,
  tracksHours,
  type EntryKind,
  type HoursEntry,
  type HoursProject,
} from '../shared/hours'

/**
 * Servidor MCP das Horas: deixa um Claude ver os projetos e o mês, e lançar ou
 * editar o que foi feito. De propósito não há ferramenta para excluir.
 *
 * Os nomes e campos são em português porque é assim que o usuário fala com o
 * Claude ("lança no Acme o que fiz hoje").
 */

const KIND_FROM_PT = { trabalho: 'work', ferias: 'vacation', folga: 'off' } as const
const KIND_TO_PT: Record<EntryKind, keyof typeof KIND_FROM_PT> = {
  work: 'trabalho',
  vacation: 'ferias',
  off: 'folga',
}

const INSTRUCTIONS = [
  'Registro de horas e atividades do All in One Dev, organizado por projeto e por mês.',
  'Antes de lançar, chame listar_projetos para ver os nomes e se o projeto guarda horas.',
  'Cada lançamento tem um título curto (o que foi feito) e uma descrição detalhada opcional em Markdown.',
  'Datas no formato AAAA-MM-DD. Se o usuário não disser o dia, pergunte em vez de supor.',
  'Tudo o que você lançar aparece marcado como "Claude" na tela, para o usuário revisar.',
].join(' ')

const fields = {
  projeto: z.string().min(1).describe('Nome ou id do projeto, como aparece em listar_projetos.'),
  data: z.string().describe('Dia do lançamento, AAAA-MM-DD.'),
  data_fim: z
    .string()
    .describe('Último dia, AAAA-MM-DD, só para períodos (ex.: férias). Precisa ser no mesmo mês.'),
  tipo: z.enum(['trabalho', 'ferias', 'folga']).describe('Padrão: trabalho.'),
  titulo: z.string().describe('O que foi feito, em uma ou duas frases. É a linha da tabela e do PDF.'),
  descricao: z
    .string()
    .describe('Descrição detalhada em Markdown: um parágrafo ou item por coisa feita. Opcional.'),
  horas: z
    .union([z.number(), z.string()])
    .describe(
      'Horas trabalhadas: número decimal (1.5) ou texto ("1:30", "1h30"). Só em projetos que guardam horas.',
    ),
  incluir_descricao_no_pdf: z.boolean().describe('Se a descrição detalhada sai no PDF do mês. Padrão: sim.'),
}

export interface EntryArgs {
  data?: string
  data_fim?: string
  tipo?: keyof typeof KIND_FROM_PT
  titulo?: string
  descricao?: string
  horas?: number | string
  incluir_descricao_no_pdf?: boolean
}

/** Converte os campos em português para os do app. A validação fica em `applyEntryInput`. */
export function toInput(args: EntryArgs, project: HoursProject): Record<string, unknown> {
  const input: Record<string, unknown> = {}
  if (args.data !== undefined) input.date = args.data
  if (args.data_fim !== undefined) input.endDate = args.data_fim
  if (args.tipo !== undefined) input.kind = KIND_FROM_PT[args.tipo]
  if (args.titulo !== undefined) input.title = args.titulo
  if (args.descricao !== undefined) input.details = args.descricao
  if (args.incluir_descricao_no_pdf !== undefined) input.detailsInPdf = args.incluir_descricao_no_pdf
  if (args.horas !== undefined && tracksHours(project)) {
    // Número = horas decimais; o texto é lido pelo mesmo leitor da tela.
    input.minutes = typeof args.horas === 'number' ? Math.round(args.horas * 60) : args.horas
  }
  return input
}

export function entryView(entry: HoursEntry, project: HoursProject): Record<string, unknown> {
  return {
    id: entry.id,
    data: entry.date,
    ...(entry.endDate ? { data_fim: entry.endDate } : {}),
    tipo: KIND_TO_PT[entry.kind],
    titulo: entry.title,
    descricao: entry.details,
    ...(tracksHours(project) ? { horas: formatDuration(entry.minutes) || null } : {}),
    incluir_descricao_no_pdf: entry.detailsInPdf,
    lancado_por: entry.origin === 'user' ? 'usuário' : AUTHOR_LABEL[entry.origin],
  }
}

const ok = (data: unknown): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
})
const fail = (err: unknown): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
})

export function createHoursMcpServer(hours: HoursService, version = '1.0.0'): McpServer {
  const server = new McpServer({ name: 'dev-suite-horas', version }, { instructions: INSTRUCTIONS })

  /** Roda a ferramenta, registra o uso e transforma erro em resposta legível para o modelo. */
  const run = async (task: () => Promise<unknown>): Promise<CallToolResult> => {
    void hours.touchMcp(server.server.getClientVersion()?.name ?? null)
    try {
      return ok(await task())
    } catch (err) {
      return fail(err)
    }
  }

  server.registerTool(
    'listar_projetos',
    {
      title: 'Listar projetos',
      description:
        'Lista os projetos das Horas: nome, cliente, forma de cobrança e meses que já têm lançamentos.',
      annotations: { readOnlyHint: true },
    },
    () =>
      run(async () => {
        const { projects } = await hours.getConfig()
        return Promise.all(
          projects.map(async (p) => ({
            id: p.id,
            nome: p.name,
            cliente: p.client,
            situacao: p.status === 'active' ? 'em andamento' : 'concluído',
            cobranca: BILLING_LABEL[p.billing],
            guarda_horas: tracksHours(p),
            meses_com_lancamentos: (await hours.listMonths(p.id)).map((m) => m.month),
          })),
        )
      }),
  )

  server.registerTool(
    'listar_lancamentos',
    {
      title: 'Listar lançamentos do mês',
      description:
        'Mostra os lançamentos de um projeto em um mês, com o resumo (dias trabalhados, férias, horas).',
      inputSchema: { projeto: fields.projeto, mes: z.string().describe('Mês no formato AAAA-MM.') },
      annotations: { readOnlyHint: true },
    },
    ({ projeto, mes }) =>
      run(async () => {
        if (!isValidMonth(mes)) throw new Error('Mês inválido. Use AAAA-MM, por exemplo 2026-11.')
        const project = await hours.findProject(projeto)
        const entries = await hours.getMonth(project.id, mes)
        const summary = summarizeMonth(project, entries)
        return {
          projeto: project.name,
          mes,
          cobranca: BILLING_LABEL[project.billing],
          resumo: {
            dias_trabalhados: summary.workedDays,
            dias_de_ferias: summary.vacationDays,
            ...(tracksHours(project) ? { horas: formatDuration(summary.minutes) } : {}),
            ...(project.billing === 'hourly' && summary.amount !== null
              ? { valor: formatMoney(summary.amount) }
              : {}),
          },
          lancamentos: entries.map((e) => entryView(e, project)),
        }
      }),
  )

  server.registerTool(
    'adicionar_lancamento',
    {
      title: 'Adicionar lançamento',
      description:
        'Registra o que foi feito em um dia (ou um período de férias/folga). Fica marcado como lançado pelo Claude.',
      inputSchema: {
        projeto: fields.projeto,
        data: fields.data,
        titulo: fields.titulo.optional(),
        descricao: fields.descricao.optional(),
        horas: fields.horas.optional(),
        tipo: fields.tipo.optional(),
        data_fim: fields.data_fim.optional(),
        incluir_descricao_no_pdf: fields.incluir_descricao_no_pdf.optional(),
      },
    },
    ({ projeto, ...args }) =>
      run(async () => {
        const project = await hours.findProject(projeto)
        const entry = await hours.addEntry(project.id, toInput(args, project), 'claude')
        return { projeto: project.name, lancamento: entryView(entry, project) }
      }),
  )

  server.registerTool(
    'editar_lancamento',
    {
      title: 'Editar lançamento',
      description:
        'Altera um lançamento existente. Envie só os campos que mudam; os outros ficam como estão. Use o id de listar_lancamentos.',
      inputSchema: {
        projeto: fields.projeto,
        id: z.string().min(1).describe('Id do lançamento.'),
        data: fields.data.optional(),
        titulo: fields.titulo.optional(),
        descricao: fields.descricao.optional(),
        horas: fields.horas.optional(),
        tipo: fields.tipo.optional(),
        data_fim: fields.data_fim.optional(),
        incluir_descricao_no_pdf: fields.incluir_descricao_no_pdf.optional(),
      },
      annotations: { idempotentHint: true },
    },
    ({ projeto, id, ...args }) =>
      run(async () => {
        const project = await hours.findProject(projeto)
        const entry = await hours.updateEntry(project.id, id, toInput(args, project), 'claude')
        return { projeto: project.name, lancamento: entryView(entry, project) }
      }),
  )

  return server
}
