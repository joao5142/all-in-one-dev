import { proposalState, proposalTotals, type Proposal, type ProposalState } from '@shared/proposals'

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
