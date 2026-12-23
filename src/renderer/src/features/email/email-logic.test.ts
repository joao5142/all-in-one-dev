import { describe, expect, it } from 'vitest'
import type { EmailAccount, EmailHeader } from '@shared/email'
import { newProposal, type Proposal } from '@shared/proposals'
import { initials } from '@/lib/initials'
import { byDay, bySender, dayGroup, isNotice, noticeSummary, proposalOf } from './email-logic'
import { ACCOUNT_COLORS, accountColors } from './account-look'

const mail = (name: string, address: string, date = '2026-12-23T13:00:00Z', automatic = false): EmailHeader => ({
  accountId: 'a', uid: 1, from: { name, address }, subject: '', date, seen: false, attachments: false, automatic, snippet: '',
}) // prettier-ignore

describe('caixa de pessoas', () => {
  it('a escolha da pessoa vale mais que a detecção', () => {
    const robot = mail('Loja', 'Contato@loja.com', undefined, true)
    expect(isNotice(robot, {})).toBe(true)
    expect(isNotice(robot, { 'contato@loja.com': 'person' })).toBe(false)
    expect(isNotice(mail('Ana', 'ana@x.com'), { 'ana@x.com': 'notice' })).toBe(true)
  })

  it('separa por período', () => {
    const now = new Date(2026, 11, 23, 15)
    const at = (y: number, m: number, d: number) => new Date(y, m, d, 9).toISOString()
    expect(dayGroup(at(2026, 11, 23), now)).toBe('Hoje')
    expect(dayGroup(at(2026, 11, 22), now)).toBe('Ontem')
    expect(dayGroup(at(2026, 11, 17), now)).toBe('Últimos 7 dias')
    expect(dayGroup(at(2026, 11, 16), now)).toBe('Dezembro')
    expect(dayGroup(at(2025, 10, 3), now)).toBe('Novembro de 2025')
    expect(dayGroup('', now)).toBe('Sem data')
    const list = [at(2026, 11, 23), at(2026, 11, 23), at(2026, 11, 22)].map((d) => mail('A', 'a@x.com', d))
    expect(byDay(list, now).map(([t, m]) => [t, m.length])).toEqual([['Hoje', 2], ['Ontem', 1]]) // prettier-ignore
  })

  it('conta sem cor escolhida não repete a de outra', () => {
    const accounts = ['a', 'b', 'c'].map((id) => ({ id }) as EmailAccount)
    const [indigo, green, amber] = ACCOUNT_COLORS.map((c) => c.color)
    expect(accountColors(accounts, {})).toEqual({ a: indigo, b: green, c: amber })
    expect(accountColors(accounts, { a: { color: 1 } })).toEqual({ a: green, b: indigo, c: amber })
    const many = Array.from({ length: 10 }, (_, i) => ({ id: String(i) }) as EmailAccount)
    expect(Object.values(accountColors(many, {})).every(Boolean)).toBe(true)
  })

  it('junta os avisos por remetente', () => {
    const list = ['GitHub', 'Hostinger', 'GitHub', 'Banco', 'Google'].map((n) => mail(n, `${n}@x.com`))
    const groups = bySender(list)
    expect(groups.map((g) => [g.name, g.messages.length])).toEqual([
      ['GitHub', 2],
      ['Hostinger', 1],
      ['Banco', 1],
      ['Google', 1],
    ])
    expect(noticeSummary(groups)).toBe('de GitHub, Hostinger e mais 2')
    expect(noticeSummary(groups.slice(0, 2))).toBe('de GitHub e Hostinger')
  })

  it('iniciais aceitam nome com símbolo e nome vazio', () => {
    expect(initials('Marina Lopes')).toBe('ML')
    expect(initials('"Suporte" (Loja)')).toBe('SL')
    expect(initials('ana@x.com')).toBe('AX')
    expect(initials('')).toBe('?')
  })

  it('acha a proposta pelo e-mail, pelo domínio da empresa ou pelo nome completo', () => {
    const p = (patch: Partial<Proposal>): Proposal => ({ ...newProposal([]), ...patch })
    const marina = { name: 'Marina Lopes', address: 'marina@cliente.com' }
    expect(proposalOf(marina, [p({ contact: 'A/C: Marina Lopes, Financeiro' })])).not.toBeNull()
    expect(proposalOf(marina, [p({ contact: 'marina@cliente.com' })])).not.toBeNull()
    expect(proposalOf(marina, [p({ contact: 'compras@cliente.com' })])).not.toBeNull()
    expect(proposalOf(marina, [p({ client: 'Marina' }), p({ client: 'Ana Marina Lopesson' })])).toBeNull()
    expect(proposalOf({ name: 'Marina', address: 'm@x.com' }, [p({ client: 'Marina' })])).toBeNull()
    const gmail = { name: 'Zé', address: 'ze@gmail.com' }
    expect(proposalOf(gmail, [p({ contact: 'outro@gmail.com' })])).toBeNull()
    const old = p({ client: 'Marina Lopes', updatedAt: '2026-01-01' })
    const recent = p({ client: 'Marina Lopes', updatedAt: '2026-12-01' })
    expect(proposalOf(marina, [old, recent])).toBe(recent)
  })
})
