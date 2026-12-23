/**
 * Propostas e orçamentos. Arquivo puro (sem Node nem DOM): tipos, validação e
 * contas, usados pela interface e pelo processo principal (PDF).
 *
 * Em disco, dentro da biblioteca (para entrar no backup):
 *   Propostas/propostas.json     todas as propostas
 *   Propostas/PDF/<nº> <título>.pdf   cópia guardada quando a proposta é aprovada
 */
import { isValidDate } from './hours'

export const PROPOSALS_FOLDER = 'Propostas'
export const PROPOSALS_FILE = 'propostas.json'
export const PROPOSALS_PDF_FOLDER = 'PDF'

export type ProposalStatus = 'draft' | 'sent' | 'approved' | 'rejected'
/** Situação mostrada: "enviada" com a validade vencida aparece como expirada. */
export type ProposalState = ProposalStatus | 'expired'
/** Por hora (horas × valor), valor fechado para tudo, ou um valor por etapa. */
export type ProposalBilling = 'hourly' | 'fixed' | 'steps'

export const STATE_LABEL: Record<ProposalState, string> = {
  draft: 'Rascunho',
  sent: 'Enviada',
  approved: 'Aprovada',
  rejected: 'Recusada',
  expired: 'Expirada',
}
export const BILLING_LABEL: Record<ProposalBilling, string> = {
  hourly: 'Por hora',
  fixed: 'Valor fixo',
  steps: 'Por etapa',
}

export interface ProposalStep {
  id: string
  title: string
  description: string
  /** Estimativa em horas (opcional fora do "por hora"). */
  hours: number | null
  /** Valor da etapa, só no "por etapa". */
  amount: number | null
}

export interface Proposal {
  id: string
  /** Número da proposta, ex.: "2026-014". */
  number: string
  title: string
  client: string
  /** A quem vai, ex.: "A/C: Financeiro". */
  contact: string
  status: ProposalStatus
  billing: ProposalBilling
  hourlyRate: number
  fixedAmount: number | null
  steps: ProposalStep[]
  context: string
  /** Uma linha por item. */
  outOfScope: string
  /** Condições de pagamento e outras, uma linha por item. */
  terms: string
  /** Prazo em semanas. */
  weeks: number | null
  /** Entrada, em % do total (0 = sem entrada). */
  entryPercent: number
  /** AAAA-MM-DD */
  issuedAt: string
  /** AAAA-MM-DD; vazio = sem validade. */
  validUntil: string
  /** AAAA-MM-DD do dia em que o cliente aprovou; vazio enquanto não aprovou. */
  approvedAt: string
  /** Projeto criado nas Horas a partir desta proposta. */
  hoursProjectId: string | null
  /** Onde ficou a cópia do PDF aprovada (relativo à pasta Propostas). */
  approvedPdf: string | null
  createdAt: string
  updatedAt: string
}

export interface ProposalsFile {
  version: 1
  proposals: Proposal[]
}

export interface ProposalTotals {
  hours: number
  total: number
  entry: number
  /** O que sobra depois da entrada. */
  remaining: number
  /** Valor de cada etapa (mesma ordem de `steps`); `null` quando a etapa não tem valor próprio. */
  stepAmounts: Array<number | null>
}

const round2 = (n: number): number => Math.round(n * 100) / 100
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const str = (v: unknown, max = 4000): string => (typeof v === 'string' ? v.slice(0, max) : '')
const num = (v: unknown, max = 1e9): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(round2(v), max) : null
const pad = (n: number, size = 2): string => String(n).padStart(size, '0')
export const isoDay = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return isoDay(new Date(y, m - 1, d + days))
}

let counter = 0
const newId = (prefix: string): string =>
  `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export function newStep(): ProposalStep {
  return { id: newId('s-'), title: '', description: '', hours: null, amount: null }
}

/** Próximo número do ano: "2026-001", "2026-002"… */
export function nextNumber(existing: Array<Pick<Proposal, 'number'>>, year: number): string {
  const used = existing
    .map((p) => new RegExp(`^${year}-(\\d+)$`).exec(p.number))
    .map((m) => (m ? Number(m[1]) : 0))
  return `${year}-${pad(Math.max(0, ...used) + 1, 3)}`
}

export const DEFAULT_TERMS =
  'Pagamento em até 10 dias após a nota fiscal.\nHoras fora do escopo são combinadas e aprovadas antes.'

export function newProposal(existing: Proposal[], now = new Date()): Proposal {
  const today = isoDay(now)
  return {
    id: newId('pr-'),
    number: nextNumber(existing, now.getFullYear()),
    title: '',
    client: '',
    contact: '',
    status: 'draft',
    billing: 'hourly',
    hourlyRate: existing[0]?.hourlyRate ?? 0,
    fixedAmount: null,
    steps: [newStep()],
    context: '',
    outOfScope: '',
    terms: DEFAULT_TERMS,
    weeks: null,
    entryPercent: 0,
    issuedAt: today,
    validUntil: addDays(today, 30),
    approvedAt: '',
    hoursProjectId: null,
    approvedPdf: null,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  }
}

/** Cópia para reaproveitar: volta a rascunho, com número e datas novos. */
export function duplicateProposal(source: Proposal, existing: Proposal[], now = new Date()): Proposal {
  const base = newProposal(existing, now)
  return {
    ...source,
    id: base.id,
    number: base.number,
    title: source.title ? `${source.title} (cópia)` : '',
    status: 'draft',
    steps: source.steps.map((s) => ({ ...s, id: newStep().id })),
    issuedAt: base.issuedAt,
    validUntil: base.validUntil,
    approvedAt: '',
    hoursProjectId: null,
    approvedPdf: null,
    createdAt: base.createdAt,
    updatedAt: base.updatedAt,
  }
}

export function proposalTotals(p: Proposal): ProposalTotals {
  const hours = round2(p.steps.reduce((sum, s) => sum + (s.hours ?? 0), 0))
  const stepAmounts = p.steps.map((s) =>
    p.billing === 'hourly'
      ? round2((s.hours ?? 0) * p.hourlyRate)
      : p.billing === 'steps'
        ? (s.amount ?? 0)
        : null,
  )
  const total =
    p.billing === 'fixed'
      ? (p.fixedAmount ?? 0)
      : round2(stepAmounts.reduce<number>((a, b) => a + (b ?? 0), 0))
  const entry = round2((total * Math.min(100, Math.max(0, p.entryPercent))) / 100)
  return { hours, total, entry, remaining: round2(total - entry), stepAmounts }
}

export function proposalState(
  p: Pick<Proposal, 'status' | 'validUntil'>,
  today = isoDay(new Date()),
): ProposalState {
  return p.status === 'sent' && p.validUntil && p.validUntil < today ? 'expired' : p.status
}

/** Linhas não vazias de um campo "uma linha por item", sem o marcador que a pessoa tenha digitado. */
export const linesOf = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*[-•*]\s*/, '').trim())
    .filter(Boolean)

function normalizeStep(raw: unknown): ProposalStep | null {
  if (!isRecord(raw)) return null
  return {
    id: str(raw.id, 60) || newStep().id,
    title: str(raw.title, 200),
    description: str(raw.description, 1000),
    hours: num(raw.hours, 100000),
    amount: num(raw.amount),
  }
}

function normalizeProposal(raw: unknown): Proposal | null {
  if (!isRecord(raw) || !str(raw.id, 60)) return null
  const status = raw.status
  const billing = raw.billing
  const now = new Date().toISOString()
  const issuedAt = isValidDate(raw.issuedAt) ? raw.issuedAt : isoDay(new Date())
  return {
    id: str(raw.id, 60),
    number: str(raw.number, 30),
    title: str(raw.title, 200),
    client: str(raw.client, 200),
    contact: str(raw.contact, 200),
    status: status === 'sent' || status === 'approved' || status === 'rejected' ? status : 'draft',
    billing: billing === 'fixed' || billing === 'steps' ? billing : 'hourly',
    hourlyRate: num(raw.hourlyRate) ?? 0,
    fixedAmount: num(raw.fixedAmount),
    steps: (Array.isArray(raw.steps) ? raw.steps : [])
      .slice(0, 60)
      .map(normalizeStep)
      .filter((s): s is ProposalStep => s !== null),
    context: str(raw.context),
    outOfScope: str(raw.outOfScope),
    terms: str(raw.terms),
    weeks: num(raw.weeks, 520),
    entryPercent: Math.min(100, num(raw.entryPercent) ?? 0),
    issuedAt,
    validUntil: isValidDate(raw.validUntil) ? raw.validUntil : '',
    // Aprovadas antes de o app guardar este dia contam no dia da emissão.
    approvedAt: status !== 'approved' ? '' : isValidDate(raw.approvedAt) ? raw.approvedAt : issuedAt,
    hoursProjectId: str(raw.hoursProjectId, 60) || null,
    approvedPdf: str(raw.approvedPdf, 300) || null,
    createdAt: str(raw.createdAt, 40) || now,
    updatedAt: str(raw.updatedAt, 40) || now,
  }
}

/** Confere o arquivo inteiro (lido do disco ou vindo da interface). Nunca lança: o que for inválido sai. */
export function normalizeProposals(raw: unknown): ProposalsFile {
  const list = isRecord(raw) && Array.isArray(raw.proposals) ? raw.proposals : []
  const seen = new Set<string>()
  const proposals = list
    .slice(0, 2000)
    .map(normalizeProposal)
    .filter((p): p is Proposal => p !== null && !seen.has(p.id) && Boolean(seen.add(p.id)))
  return { version: 1, proposals }
}

const INVALID_FILE = /[<>:"/\\|?*]/g
/** Nome do arquivo PDF: "2026-014 Portal do cooperado". */
export function proposalFileName(p: Pick<Proposal, 'number' | 'title'>): string {
  const clean = `${p.number} ${p.title}`
    .replace(INVALID_FILE, ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, 120)
    .trim()
  return clean || 'Proposta'
}

/** Horas estimadas nas propostas aprovadas ligadas ao projeto das Horas (0 se nenhuma). */
export function approvedHoursFor(proposals: Proposal[], hoursProjectId: string): number {
  return round2(
    proposals
      .filter((p) => p.status === 'approved' && p.hoursProjectId === hoursProjectId)
      .reduce((sum, p) => sum + proposalTotals(p).hours, 0),
  )
}
