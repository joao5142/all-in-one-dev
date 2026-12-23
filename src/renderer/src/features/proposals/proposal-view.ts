import { proposalState, proposalTotals, type Proposal, type ProposalState } from '@shared/proposals'
import { dateBr } from './proposals-ui'

export type GroupId = 'sent' | 'draft' | 'approved' | 'closed'

export interface ProposalGroup {
  id: GroupId
  proposals: Proposal[]
}

const GROUP: Record<ProposalState, GroupId> = {
  sent: 'sent',
  draft: 'draft',
  approved: 'approved',
  rejected: 'closed',
  expired: 'closed',
}

/** Na ordem do que pede atenção: quem espera resposta (a que vence antes primeiro), rascunhos, aprovadas e o resto. */
export function groupProposals(proposals: Proposal[], today: string): ProposalGroup[] {
  const groups: Record<GroupId, Proposal[]> = { sent: [], draft: [], approved: [], closed: [] }
  for (const p of proposals) groups[GROUP[proposalState(p, today)]].push(p)
  const newest = (a: Proposal, b: Proposal): number =>
    b.issuedAt.localeCompare(a.issuedAt) || b.number.localeCompare(a.number)
  groups.sent.sort((a, b) => (a.validUntil || '9999').localeCompare(b.validUntil || '9999'))
  groups.draft.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  groups.approved.sort(newest)
  groups.closed.sort(newest)
  return (['sent', 'draft', 'approved', 'closed'] as const)
    .map((id) => ({ id, proposals: groups[id] }))
    .filter((g) => g.proposals.length > 0)
}

export const sumOf = (proposals: Proposal[]): number =>
  proposals.reduce((sum, p) => sum + proposalTotals(p).total, 0)

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

/** "Vence em 3 dias", "Vence hoje", "Venceu há 2 dias" ou "Sem validade". */
export function validityText(validUntil: string, today: string): string {
  if (!validUntil) return 'Sem validade'
  const days = daysBetween(today, validUntil)
  if (days === 0) return 'Vence hoje'
  if (days === 1) return 'Vence amanhã'
  if (days === -1) return 'Venceu ontem'
  return days > 0 ? `Vence em ${days} dias` : `Venceu há ${-days} dias`
}

/** Vence em até 5 dias: ainda dá tempo de cobrar uma resposta. */
export const isUrgent = (p: Proposal, today: string): boolean =>
  proposalState(p, today) === 'sent' && !!p.validUntil && daysBetween(today, p.validUntil) <= 5

/** O que ainda falta para mandar um rascunho. Vazio: pronta. */
export function missingParts(p: Proposal): string[] {
  return [
    p.title.trim() ? '' : 'o título',
    p.client.trim() ? '' : 'o cliente',
    p.steps.some((s) => s.title.trim()) ? '' : 'as etapas',
    proposalTotals(p).total > 0 ? '' : 'o valor',
  ].filter(Boolean)
}

/** "Falta o cliente e o valor" */
export function missingText(parts: string[]): string {
  if (!parts.length) return 'Pronta para enviar'
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} e ${parts.at(-1)}` : parts[0]
  return `${parts.length > 1 || parts[0] === 'as etapas' ? 'Faltam' : 'Falta'} ${text}`
}

export interface YearFigures {
  approved: Proposal[]
  total: number
  /** Valor aprovado em cada mês, de janeiro a dezembro. */
  months: number[]
  /** Enviadas que ainda podem ser aceitas. Só no ano corrente. */
  pending: number
  /** Quantas tiveram resposta (ou venceram sem ela) no ano. */
  decided: number
}

export function yearFigures(proposals: Proposal[], year: string, today: string): YearFigures {
  const months = Array<number>(12).fill(0)
  const approved = proposals
    .filter((p) => p.status === 'approved' && p.approvedAt.startsWith(year))
    .sort((a, b) => b.approvedAt.localeCompare(a.approvedAt) || b.number.localeCompare(a.number))
  for (const p of approved) months[Number(p.approvedAt.slice(5, 7)) - 1]! += proposalTotals(p).total
  const lost = proposals.filter(
    (p) => GROUP[proposalState(p, today)] === 'closed' && p.issuedAt.startsWith(year),
  )
  return {
    approved,
    total: sumOf(approved),
    months,
    pending: today.startsWith(year) ? sumOf(proposals.filter((p) => proposalState(p, today) === 'sent')) : 0,
    decided: approved.length + lost.length,
  }
}

/** Anos com alguma aprovação, mais o corrente, do mais novo para o mais antigo. */
export const approvalYears = (proposals: Proposal[], today: string): string[] =>
  [
    ...new Set([
      today.slice(0, 4),
      ...proposals.filter((p) => p.status === 'approved').map((p) => p.approvedAt.slice(0, 4)),
    ]),
  ].sort((a, b) => b.localeCompare(a))

/** "800", "9,6 mil", "31 mil", "1,2 mi": o que cabe em cima de uma barra. */
export function compactMoney(value: number): string {
  const scaled = (n: number): string => n.toLocaleString('pt-BR', { maximumFractionDigits: n < 10 ? 1 : 0 })
  if (value >= 999_500) return `${scaled(value / 1e6)} mi`
  return value >= 1000 ? `${scaled(value / 1000)} mil` : scaled(value)
}

export type NextKind = 'urgent' | 'ready' | 'waiting' | 'incomplete' | 'project'

export interface NextStep {
  kind: NextKind
  proposal: Proposal
  text: string
}

/** A proposta em destaque: a que vence logo, a pronta para enviar, a que espera resposta, a incompleta ou a sem projeto. */
export function nextStep(proposals: Proposal[], today: string): NextStep | null {
  const groups = groupProposals(proposals, today)
  const of = (id: GroupId): Proposal[] => groups.find((g) => g.id === id)?.proposals ?? []
  const [sent] = of('sent')
  const waiting = (kind: NextKind): NextStep => {
    const who = sent!.client.trim() || 'O cliente'
    const days = sent!.validUntil ? daysBetween(today, sent!.validUntil) : null
    const text =
      days === null
        ? `${who} ainda não respondeu`
        : days === 0
          ? `${who} só tem hoje para responder`
          : days === 1
            ? `${who} tem até amanhã para responder`
            : kind === 'urgent'
              ? `${who} tem mais ${days} dias para responder`
              : `${who} tem até ${dateBr(sent!.validUntil).slice(0, 5)} para responder`
    return { kind, proposal: sent!, text }
  }
  if (sent && isUrgent(sent, today)) return waiting('urgent')
  const ready = of('draft').find((p) => !missingParts(p).length)
  if (ready) return { kind: 'ready', proposal: ready, text: 'Esta proposta já pode ser enviada' }
  if (sent) return waiting('waiting')
  const [draft] = of('draft')
  if (draft)
    return { kind: 'incomplete', proposal: draft, text: `${missingText(missingParts(draft))} para enviar` }
  const loose = of('approved').find((p) => !p.hoursProjectId && p.approvedAt.startsWith(today.slice(0, 4)))
  return loose ? { kind: 'project', proposal: loose, text: 'Aprovada. Falta o projeto nas Horas' } : null
}

/** `mailto:` com a cobrança escrita. O endereço é o que estiver em "A quem vai" ou em "Cliente". */
export function reminderLink(p: Proposal): string {
  const [to = ''] = `${p.contact} ${p.client}`.match(/[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}/i) ?? []
  const name = p.title.trim() ? `"${p.title.trim()}" (nº ${p.number})` : `nº ${p.number}`
  const body = [
    'Olá, tudo bem?',
    `Passando para saber se vocês conseguiram ver a proposta ${name}.${p.validUntil ? ` Ela vale até ${dateBr(p.validUntil)}.` : ''}`,
    'Se tiver alguma dúvida ou algo para ajustar, é só me dizer.',
  ].join('\r\n\r\n')
  const subject = `Proposta nº ${p.number}${p.title.trim() ? `: ${p.title.trim()}` : ''}`
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
