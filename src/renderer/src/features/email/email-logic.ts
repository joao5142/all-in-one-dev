import type { EmailHeader } from '@shared/email'
import type { Proposal } from '@shared/proposals'
import { addDays, localDay } from '@/lib/time'

/** Correção feita pela pessoa: este remetente é gente ou é aviso. */
export type SenderKind = 'person' | 'notice'

const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

export const senderName = (from: EmailHeader['from']): string =>
  from.name || from.address || 'Remetente desconhecido'

export function initials(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? []
  return (
    words
      .slice(0, 2)
      .map((w) => [...w][0])
      .join('')
      .toUpperCase() || '?'
  )
}

export function isNotice(
  message: Pick<EmailHeader, 'from' | 'automatic'>,
  senders: Record<string, SenderKind>,
): boolean {
  const chosen = senders[message.from.address.toLowerCase()]
  return chosen ? chosen === 'notice' : message.automatic
}

const month = new Intl.DateTimeFormat('pt-BR', { month: 'long' })
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** Título do grupo de dias: "Hoje", "Ontem", "Últimos 7 dias" ou o mês. */
export function dayGroup(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime()) || date.getTime() === 0) return 'Sem data'
  const day = localDay(date)
  const today = localDay(now)
  if (day >= today) return 'Hoje'
  if (day === addDays(today, -1)) return 'Ontem'
  if (day > addDays(today, -7)) return 'Últimos 7 dias'
  return capital((date.getFullYear() === now.getFullYear() ? month : monthYear).format(date))
}

/** Junta mensagens seguidas do mesmo período (a lista já vem da mais nova para a mais antiga). */
export function byDay(messages: EmailHeader[], now = new Date()): Array<[string, EmailHeader[]]> {
  const groups: Array<[string, EmailHeader[]]> = []
  for (const m of messages) {
    const title = dayGroup(m.date, now)
    const last = groups.at(-1)
    if (last?.[0] === title) last[1].push(m)
    else groups.push([title, [m]])
  }
  return groups
}

export interface NoticeSender {
  address: string
  name: string
  messages: EmailHeader[]
}

/** Avisos juntos por remetente, do que escreveu por último para o que escreveu antes. */
export function bySender(messages: EmailHeader[]): NoticeSender[] {
  const groups = new Map<string, NoticeSender>()
  for (const m of messages) {
    const key = m.from.address.toLowerCase()
    const group = groups.get(key)
    if (group) group.messages.push(m)
    else groups.set(key, { address: m.from.address, name: senderName(m.from), messages: [m] })
  }
  return [...groups.values()]
}

/** "de GitHub, Hostinger e mais 2" */
export function noticeSummary(senders: NoticeSender[]): string {
  const names = [...new Set(senders.map((s) => s.name))]
  if (names.length <= 2) return `de ${names.join(' e ')}`
  return `de ${names.slice(0, 2).join(', ')} e mais ${names.length - 2}`
}

/** Provedores abertos: o domínio não diz de que empresa a pessoa é. */
const PUBLIC =
  /^(gmail|googlemail|outlook|hotmail|live|msn|icloud|me|mac|yahoo|ymail|uol|bol|terra|ig|proton|protonmail|zoho)\./i

/**
 * A proposta mais recente desta pessoa: pelo e-mail (ou o domínio da empresa) escrito em
 * "Cliente" ou "A quem vai", ou pelo nome completo dela ali.
 */
export function proposalOf(from: EmailHeader['from'], proposals: Proposal[]): Proposal | null {
  const address = from.address.toLowerCase()
  const domain = address.split('@')[1] ?? ''
  const name = fold(from.name)
  const words = (text: string): string => ` ${fold(text).replace(/[^\p{L}\p{N}@._+-]+/gu, ' ')} `
  const matches = proposals.filter((p) => {
    const text = words(`${p.client} / ${p.contact}`)
    if (address && text.includes(` ${address} `)) return true
    if (domain && !PUBLIC.test(domain) && text.includes(`@${domain} `)) return true
    return /\S \S/.test(name) && text.includes(words(name))
  })
  return matches.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null
}
