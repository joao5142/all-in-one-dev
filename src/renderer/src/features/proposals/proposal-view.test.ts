import { describe, expect, it } from 'vitest'
import { newProposal, type Proposal } from '@shared/proposals'
import { groupProposals, isUrgent, missingParts, missingText, sumOf, validityText } from './proposal-view'

const today = '2026-12-23'
const make = (patch: Partial<Proposal>): Proposal => ({ ...newProposal([]), ...patch })

describe('lista de propostas', () => {
  it('agrupa pela situação; vencida e recusada vão para encerradas', () => {
    const list = [
      make({ id: 'a', status: 'approved', issuedAt: '2026-10-01' }),
      make({ id: 'b', status: 'sent', validUntil: '2027-01-16' }),
      make({ id: 'c', status: 'sent', validUntil: '2026-12-26' }),
      make({ id: 'd', status: 'sent', validUntil: '2026-12-01' }),
      make({ id: 'e', status: 'rejected' }),
      make({ id: 'f', status: 'sent', validUntil: '' }),
    ]
    const groups = groupProposals(list, today)
    expect(groups.map((g) => [g.id, g.proposals.map((p) => p.id).sort()])).toEqual([
      ['sent', ['b', 'c', 'f']],
      ['approved', ['a']],
      ['closed', ['d', 'e']],
    ])
    // A que vence antes vem primeiro; sem validade, por último.
    expect(groups[0]!.proposals.map((p) => p.id)).toEqual(['c', 'b', 'f'])
  })

  it('diz quando vence e quando já pede pressa', () => {
    expect(validityText('2026-12-23', today)).toBe('Vence hoje')
    expect(validityText('2026-12-24', today)).toBe('Vence amanhã')
    expect(validityText('2027-01-16', today)).toBe('Vence em 24 dias')
    expect(validityText('2026-12-20', today)).toBe('Venceu há 3 dias')
    expect(validityText('', today)).toBe('Sem validade')
    expect(isUrgent(make({ status: 'sent', validUntil: '2026-12-28' }), today)).toBe(true)
    expect(isUrgent(make({ status: 'sent', validUntil: '2026-12-29' }), today)).toBe(false)
    expect(isUrgent(make({ status: 'draft', validUntil: '2026-12-24' }), today)).toBe(false)
  })

  it('diz o que falta num rascunho', () => {
    expect(missingText(missingParts(newProposal([])))).toBe('Faltam o título, o cliente, as etapas e o valor')
    const step = { id: 's', title: 'Tela', description: '', hours: 10, amount: null }
    const ready = make({ title: 'Portal', client: 'Acme', hourlyRate: 100, steps: [step] })
    expect(missingText(missingParts(ready))).toBe('Pronta para enviar')
    expect(missingText(missingParts({ ...ready, client: ' ' }))).toBe('Falta o cliente')
    expect(sumOf([ready, ready])).toBe(2000)
  })
})
