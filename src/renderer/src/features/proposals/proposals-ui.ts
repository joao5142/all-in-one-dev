/** Cores, classes e formatos usados pelas telas de Propostas. */
import { formatMoney } from '@shared/hours'
import { type ProposalState } from '@shared/proposals'

export const DOT: Record<ProposalState, string> = {
  draft: 'bg-ink-faint',
  sent: 'bg-warn',
  approved: 'bg-ok',
  rejected: 'bg-danger',
  expired: 'border border-ink-faint',
}

export const short = (value: number): string => formatMoney(value).replace(/,00$/, '')

export const dateBr = (d: string): string => (d ? d.split('-').reverse().join('/') : '')

export const MONTHS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]
