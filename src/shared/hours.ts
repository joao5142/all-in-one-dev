/**
 * Horas: registro do que foi feito em cada projeto, mês a mês.
 *
 * Este arquivo é puro (sem Node nem DOM): tipos, validação e contas. É usado
 * pela interface, pelo processo principal e pelo servidor MCP, para os três
 * aplicarem exatamente as mesmas regras.
 *
 * Em disco (dentro da biblioteca, para entrar no backup):
 *   Horas/horas.json              projetos e dados do relatório
 *   Horas/<projeto>/<AAAA-MM>.json  lançamentos de um mês
 */

export const HOURS_FOLDER = 'Horas'
export const HOURS_CONFIG_FILE = 'horas.json'
/** Dentro de `.devsuite`: quando o servidor MCP foi usado pela última vez. */
export const MCP_STATUS_FILE = 'mcp.json'

/** Como o projeto é cobrado: por hora, valor fixo no mês ou só registro (sem valor). */
export type BillingMode = 'hourly' | 'fixed' | 'log'
export type EntryKind = 'work' | 'vacation' | 'off'
/** Quem lançou: o usuário na tela, um Claude pelo MCP ou o assistente do app. */
export type EntryAuthor = 'user' | 'claude' | 'assistant'
export const AUTHOR_LABEL: Record<EntryAuthor, string> = {
  user: 'Você',
  claude: 'Claude',
  assistant: 'Assistente',
}
const toAuthor = (v: unknown): EntryAuthor | null =>
  v === 'user' || v === 'claude' || v === 'assistant' ? v : null

export const BILLING_LABEL: Record<BillingMode, string> = {
  hourly: 'Por hora',
  fixed: 'Valor fixo',
  log: 'Só registro',
}
export const KIND_LABEL: Record<EntryKind, string> = { work: 'Trabalho', vacation: 'Férias', off: 'Folga' }

export interface HoursProject {
  id: string
  name: string
  client: string
  /** Nome da pasta do projeto dentro de `Horas/` (não muda ao renomear). */
  folder: string
  status: 'active' | 'done'
  billing: BillingMode
  /** Nome do serviço cobrado por hora (ex.: "Full Stack"). */
  service: string
  hourlyRate: number
  fixedAmount: number | null
  /** Em "valor fixo" e "só registro": guardar horas só para consulta (não saem no PDF). */
  trackHours: boolean
  /** Mostrar no PDF as caixas de resumo (dias trabalhados, lançamentos, valor). */
  showSummaryInPdf: boolean
  /** Apelidos das pastas de leitura do assistente (repositórios) ligadas a este projeto. */
  sources: string[]
  /** Horas orçadas. Vazio: usa a soma das etapas da proposta aprovada ligada ao projeto. */
  budgetHours?: number | null
  createdAt: string
}

export interface HoursBranding {
  /** Marca no topo do relatório, ex.: "joao.dev". */
  brand: string
  name: string
  document: string
  email: string
  /** Cor de destaque (hex). */
  accent: string
}

export interface HoursConfig {
  version: 1
  branding: HoursBranding
  projects: HoursProject[]
}

export interface HoursEntry {
  id: string
  /** AAAA-MM-DD */
  date: string
  /** Último dia, para períodos (ex.: férias). Sempre no mesmo mês de `date`. */
  endDate: string | null
  kind: EntryKind
  title: string
  /** Descrição detalhada em Markdown. */
  details: string
  minutes: number | null
  detailsInPdf: boolean
  origin: EntryAuthor
  lastEditor: EntryAuthor
  createdAt: string
  updatedAt: string
}

export interface MonthFile {
  version: 1
  projectId: string
  /** AAAA-MM */
  month: string
  entries: HoursEntry[]
}

export interface MonthInfo {
  month: string
  entries: number
  minutes: number
}

export interface MonthSummary {
  entries: number
  workedDays: number
  vacationDays: number
  minutes: number
  /** Valor do mês; `null` quando não há valor (só registro, ou fixo sem valor informado). */
  amount: number | null
}

/** Estado da conexão com o Claude (servidor MCP). */
export interface McpInfo {
  /** Caminho do servidor no disco e se o arquivo existe (precisa de `npm run build:mcp`). */
  serverPath: string
  available: boolean
  /** Trecho para colar no `claude_desktop_config.json`. */
  desktopConfig: string
  /** Comando para registrar no Claude Code. */
  codeCommand: string
  lastSeenAt: number | null
  client: string | null
}

export type ProjectInput = Partial<Omit<HoursProject, 'id' | 'folder' | 'createdAt'>> & { id?: string }
export type EntryInput = Partial<
  Pick<HoursEntry, 'date' | 'endDate' | 'kind' | 'title' | 'details' | 'minutes' | 'detailsInPdf'>
>

export const DEFAULT_BRANDING: HoursBranding = {
  brand: 'joao.dev',
  name: '',
  document: '',
  email: '',
  accent: '#4338ca',
}

// ---------------------------------------------------------------- datas

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_RE = /^(\d{4})-(\d{2})$/
const MONTH_NAMES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

/** Datas são tratadas em UTC só para fazer contas de calendário, sem depender do fuso. */
function toUtc(date: string): Date {
  const m = DATE_RE.exec(date)
  if (!m) throw new Error(`Data inválida: ${date}. Use AAAA-MM-DD.`)
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
}

function fromUtc(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false
  return fromUtc(toUtc(value)) === value
}

export function isValidMonth(value: unknown): value is string {
  const m = typeof value === 'string' ? MONTH_RE.exec(value) : null
  return m !== null && Number(m[2]) >= 1 && Number(m[2]) <= 12
}

export const monthOf = (date: string): string => date.slice(0, 7)

/** "2026-11" + 1 -> "2026-12"; "2026-12" + 1 -> "2027-01". */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return d.toISOString().slice(0, 7)
}

/** "2026-11" -> "Novembro 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${MONTH_NAMES[m - 1]} ${y}`
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

/** 0 = domingo … 6 = sábado */
export const weekdayOf = (date: string): number => toUtc(date).getUTCDay()

/** "2026-11-30" -> "seg 30/11" */
export function dayLabel(date: string): string {
  return `${WEEKDAYS[weekdayOf(date)]} ${date.slice(8, 10)}/${date.slice(5, 7)}`
}

/** "2026-11-30" -> "30/11/2026" */
export const dateBr = (date: string): string => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`

/** Rótulo do dia ou do período de um lançamento. */
export function entryDateLabel(entry: Pick<HoursEntry, 'date' | 'endDate'>): string {
  return entry.endDate && entry.endDate !== entry.date
    ? `${dayLabel(entry.date)} a ${dayLabel(entry.endDate)}`
    : dayLabel(entry.date)
}

/** Dias úteis (segunda a sexta) do período, inclusive as pontas. */
export function businessDates(start: string, end: string | null): string[] {
  const out: string[] = []
  const last = toUtc(end ?? start)
  for (const d = toUtc(start); d <= last; d.setUTCDate(d.getUTCDate() + 1)) {
    const wd = d.getUTCDay()
    if (wd !== 0 && wd !== 6) out.push(fromUtc(d))
  }
  // Um lançamento num sábado ou domingo ainda conta como um dia.
  return out.length > 0 ? out : [start]
}

/** Todos os dias corridos do período, inclusive as pontas (um lançamento sem fim é o próprio dia). */
export function calendarDates(start: string, end: string | null): string[] {
  const out: string[] = []
  const last = toUtc(end ?? start)
  for (const d = toUtc(start); d <= last && out.length < 366; d.setUTCDate(d.getUTCDate() + 1))
    out.push(fromUtc(d))
  return out.length > 0 ? out : [start]
}

// ---------------------------------------------------------------- horas e dinheiro

/** 90 -> "1:30" */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return ''
  const m = Math.max(0, Math.round(minutes))
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

/**
 * Aceita "1:30", "1h30", "1h", "90m", "90min", "1,5" e "1.5" (horas decimais).
 * Devolve minutos, ou `null` para texto vazio. Lança erro para texto que não dá para ler.
 */
export function parseDuration(text: string): number | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '')
  if (!t) return null
  let minutes: number | null = null
  let m: RegExpExecArray | null
  if ((m = /^(\d+):([0-5]?\d)$/.exec(t))) minutes = Number(m[1]) * 60 + Number(m[2])
  else if ((m = /^(\d+)h(?:([0-5]?\d)(?:m|min)?)?$/.exec(t))) minutes = Number(m[1]) * 60 + Number(m[2] ?? 0)
  else if ((m = /^(\d+)(?:m|min)$/.exec(t))) minutes = Number(m[1])
  else if ((m = /^(\d+(?:[.,]\d+)?)$/.exec(t))) minutes = Math.round(Number(m[1].replace(',', '.')) * 60)
  if (minutes === null) throw new Error('Horas inválidas. Use 1:30, 1h30, 90m ou 1,5.')
  return minutes
}

/** 1968 -> "R$ 1.968,00" */
export function formatMoney(value: number): string {
  const [int, dec] = Math.abs(value).toFixed(2).split('.')
  return `${value < 0 ? '-' : ''}R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`
}

/** "R$ 1.968,50" | "1968.5" | "82" -> número; `null` para vazio. */
export function parseMoney(text: string): number | null {
  const t = text.replace(/[^\d.,-]/g, '')
  if (!t) return null
  // Com vírgula, ela é o separador decimal e os pontos são de milhar.
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t
  const value = Number(normalized)
  if (!Number.isFinite(value) || value < 0) throw new Error('Valor inválido.')
  return Math.round(value * 100) / 100
}

// ---------------------------------------------------------------- regras do projeto

/** O projeto guarda horas nos lançamentos? */
export const tracksHours = (p: Pick<HoursProject, 'billing' | 'trackHours'>): boolean =>
  p.billing === 'hourly' || p.trackHours

/** Horas e valor por hora só aparecem no relatório quando a cobrança é por hora. */
export const reportShowsHours = (p: Pick<HoursProject, 'billing'>): boolean => p.billing === 'hourly'

export function entryAmount(project: HoursProject, entry: HoursEntry): number | null {
  if (project.billing !== 'hourly' || entry.kind !== 'work' || entry.minutes === null) return null
  return Math.round((entry.minutes / 60) * project.hourlyRate * 100) / 100
}

export function summarizeMonth(project: HoursProject, entries: HoursEntry[]): MonthSummary {
  const worked = new Set<string>()
  const vacation = new Set<string>()
  let minutes = 0
  for (const e of entries) {
    const target = e.kind === 'work' ? worked : e.kind === 'vacation' ? vacation : null
    if (target) for (const d of businessDates(e.date, e.endDate)) target.add(d)
    if (e.kind === 'work' && tracksHours(project)) minutes += e.minutes ?? 0
  }
  let amount: number | null = null
  if (project.billing === 'hourly') amount = Math.round((minutes / 60) * project.hourlyRate * 100) / 100
  else if (project.billing === 'fixed') amount = project.fixedAmount
  return { entries: entries.length, workedDays: worked.size, vacationDays: vacation.size, minutes, amount }
}

export function sortEntries(entries: HoursEntry[]): HoursEntry[] {
  return [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
}

// ---------------------------------------------------------------- validação

export function newId(prefix: string): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback)

// eslint-disable-next-line no-control-regex -- caracteres de controle não podem estar em nomes de pasta
const INVALID_FOLDER_CHARS = /[<>:"/\\|?*\u0000-\u001f]/g

/** Nome de pasta seguro a partir do nome do projeto. */
export function folderNameFor(name: string): string {
  const clean = name
    .replace(INVALID_FOLDER_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
  return clean.slice(0, 60) || 'Projeto'
}

function cleanMinutes(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'string' ? parseDuration(value) : Number(value)
  if (n === null) return null
  if (!Number.isFinite(n) || n < 0 || n > 24 * 60 * 31) throw new Error('Horas inválidas.')
  return Math.round(n)
}

/**
 * Confere e completa os campos de um lançamento. `base` é o lançamento atual
 * (edição) ou `undefined` (novo). Lança erro com mensagem para o usuário.
 */
export function applyEntryInput(
  input: unknown,
  author: EntryAuthor,
  base?: HoursEntry,
  now = new Date().toISOString(),
): HoursEntry {
  if (!isRecord(input)) throw new Error('Lançamento inválido.')
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(input, key)

  const date = has('date') ? input.date : base?.date
  if (!isValidDate(date)) throw new Error('Informe a data no formato AAAA-MM-DD.')

  let endDate = has('endDate') ? input.endDate : (base?.endDate ?? null)
  if (endDate === '' || endDate === undefined || endDate === date) endDate = null
  if (endDate !== null) {
    if (!isValidDate(endDate)) throw new Error('Data final inválida. Use AAAA-MM-DD.')
    if (endDate < date) throw new Error('A data final vem antes da inicial.')
    if (monthOf(endDate) !== monthOf(date))
      throw new Error('O período precisa ficar dentro de um mês. Divida em dois lançamentos.')
  }

  const kindRaw = has('kind') ? input.kind : (base?.kind ?? 'work')
  if (kindRaw !== 'work' && kindRaw !== 'vacation' && kindRaw !== 'off') throw new Error('Tipo inválido.')
  const kind: EntryKind = kindRaw

  let title = (has('title') ? str(input.title) : (base?.title ?? '')).trim()
  if (!title && kind !== 'work') title = KIND_LABEL[kind]
  if (!title) throw new Error('Escreva o que foi feito.')
  if (title.length > 500) throw new Error('O título passou de 500 caracteres. Use a descrição detalhada.')

  const details = has('details') ? str(input.details).replace(/\r\n/g, '\n').trim() : (base?.details ?? '')
  if (details.length > 20_000) throw new Error('A descrição passou de 20 mil caracteres.')

  return {
    id: base?.id ?? newId('l-'),
    date,
    endDate,
    kind,
    title,
    details,
    minutes: has('minutes') ? cleanMinutes(input.minutes) : (base?.minutes ?? null),
    detailsInPdf: has('detailsInPdf') ? input.detailsInPdf !== false : (base?.detailsInPdf ?? true),
    origin: base?.origin ?? author,
    lastEditor: author,
    createdAt: base?.createdAt ?? now,
    updatedAt: now,
  }
}

function cleanAmount(value: unknown, label: string): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'string' ? parseMoney(value) : Number(value)
  if (n === null) return null
  if (!Number.isFinite(n) || n < 0) throw new Error(`${label} inválido.`)
  return Math.round(n * 100) / 100
}

function cleanSources(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('Fontes inválidas.')
  const names = value.filter((v): v is string => typeof v === 'string').map((v) => v.trim())
  return [...new Set(names.filter((v) => v && v.length <= 120))].slice(0, 20)
}

function cleanBudget(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : Number(value)
  if (!Number.isFinite(n) || n < 0 || n > 100_000) throw new Error('Horas orçadas inválidas.')
  return n === 0 ? null : Math.round(n * 100) / 100
}

/** Aviso a partir desta fração das horas orçadas. */
export const BUDGET_WARN = 0.8

export interface BudgetStatus {
  spentHours: number
  budgetHours: number
  /** 0..∞ (1 = 100%). */
  ratio: number
  level: 'ok' | 'warn' | 'over'
}

/** Horas lançadas contra as orçadas. `null` sem orçamento. */
export function budgetStatus(
  spentMinutes: number,
  budgetHours: number | null | undefined,
): BudgetStatus | null {
  if (!budgetHours || budgetHours <= 0) return null
  const spentHours = Math.round((spentMinutes / 60) * 100) / 100
  const ratio = spentHours / budgetHours
  return { spentHours, budgetHours, ratio, level: ratio >= 1 ? 'over' : ratio >= BUDGET_WARN ? 'warn' : 'ok' }
}

/** Confere os campos de um projeto. `base` é o projeto atual (edição) ou `undefined` (novo). */
export function applyProjectInput(input: unknown, base?: HoursProject): Omit<HoursProject, 'folder'> {
  if (!isRecord(input)) throw new Error('Projeto inválido.')
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(input, key)
  const name = (has('name') ? str(input.name) : (base?.name ?? '')).trim()
  if (!name) throw new Error('Informe o nome do projeto.')
  if (name.length > 80) throw new Error('O nome do projeto passou de 80 caracteres.')

  const billing = has('billing') ? input.billing : (base?.billing ?? 'hourly')
  if (billing !== 'hourly' && billing !== 'fixed' && billing !== 'log') throw new Error('Cobrança inválida.')
  const status = has('status') ? input.status : (base?.status ?? 'active')
  if (status !== 'active' && status !== 'done') throw new Error('Situação inválida.')

  return {
    id: base?.id ?? newId('p-'),
    name,
    client: (has('client') ? str(input.client) : (base?.client ?? '')).trim(),
    status,
    billing,
    service: (has('service') ? str(input.service) : (base?.service ?? '')).trim(),
    hourlyRate: has('hourlyRate')
      ? (cleanAmount(input.hourlyRate, 'Valor por hora') ?? 0)
      : (base?.hourlyRate ?? 0),
    fixedAmount: has('fixedAmount')
      ? cleanAmount(input.fixedAmount, 'Valor fixo')
      : (base?.fixedAmount ?? null),
    trackHours: has('trackHours') ? input.trackHours === true : (base?.trackHours ?? false),
    showSummaryInPdf: has('showSummaryInPdf')
      ? input.showSummaryInPdf !== false
      : (base?.showSummaryInPdf ?? true),
    sources: has('sources') ? cleanSources(input.sources) : (base?.sources ?? []),
    budgetHours: has('budgetHours') ? cleanBudget(input.budgetHours) : (base?.budgetHours ?? null),
    createdAt: base?.createdAt ?? new Date().toISOString(),
  }
}

export function applyBrandingInput(input: unknown, base: HoursBranding): HoursBranding {
  if (!isRecord(input)) throw new Error('Dados do relatório inválidos.')
  const pick = (key: keyof HoursBranding): string =>
    (typeof input[key] === 'string' ? (input[key] as string) : base[key]).trim().slice(0, 120)
  const accent = pick('accent')
  return {
    brand: pick('brand') || DEFAULT_BRANDING.brand,
    name: pick('name'),
    document: pick('document'),
    email: pick('email'),
    accent: /^#[0-9a-fA-F]{6}$/.test(accent) ? accent.toLowerCase() : base.accent,
  }
}

/** Lê o `horas.json` de forma tolerante (o arquivo pode ter sido editado à mão). */
export function normalizeConfig(raw: unknown): HoursConfig {
  const data = isRecord(raw) ? raw : {}
  const projects: HoursProject[] = []
  for (const p of Array.isArray(data.projects) ? data.projects : []) {
    if (!isRecord(p) || typeof p.id !== 'string' || !str(p.name).trim()) continue
    const clean = applyProjectInput(p, undefined)
    projects.push({
      ...clean,
      id: p.id,
      folder: str(p.folder) || folderNameFor(clean.name),
      createdAt: str(p.createdAt) || clean.createdAt,
    })
  }
  return {
    version: 1,
    branding: applyBrandingInput(isRecord(data.branding) ? data.branding : {}, DEFAULT_BRANDING),
    projects,
  }
}

/** Lê os lançamentos de um arquivo de mês, ignorando itens que não dão para aproveitar. */
export function normalizeEntries(raw: unknown, month: string): HoursEntry[] {
  const list = isRecord(raw) && Array.isArray(raw.entries) ? raw.entries : []
  const out: HoursEntry[] = []
  for (const item of list) {
    if (!isRecord(item)) continue
    try {
      const author = toAuthor(item.origin) ?? 'user'
      const entry = applyEntryInput(item, author, undefined, str(item.updatedAt) || new Date().toISOString())
      if (monthOf(entry.date) !== month) continue
      out.push({
        ...entry,
        id: str(item.id) || entry.id,
        lastEditor: toAuthor(item.lastEditor) ?? author,
        createdAt: str(item.createdAt) || entry.createdAt,
      })
    } catch {
      // item ilegível: fica de fora da tela, mas o arquivo não é apagado
    }
  }
  return sortEntries(out)
}
