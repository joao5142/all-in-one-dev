import { describe, expect, it } from 'vitest'
import {
  approvedHoursFor,
  duplicateProposal,
  linesOf,
  newProposal,
  nextNumber,
  normalizeProposals,
  proposalFileName,
  proposalState,
  proposalTotals,
  type Proposal,
} from './proposals'

const NOW = new Date(2026, 11, 15, 10, 0)
const base = (patch: Partial<Proposal> = {}): Proposal => ({
  ...newProposal([], NOW),
  hourlyRate: 160,
  steps: [
    { id: 'a', title: 'Descoberta', description: '', hours: 24, amount: 5000 },
    { id: 'b', title: 'API', description: '', hours: 96, amount: 12000.5 },
  ],
  ...patch,
})

describe('propostas', () => {
  it('numera por ano e começa do 001', () => {
    expect(nextNumber([], 2026)).toBe('2026-001')
    expect(nextNumber([{ number: '2026-013' }, { number: '2025-099' }, { number: 'X' }], 2026)).toBe(
      '2026-014',
    )
  })

  it('proposta nova vale 30 dias e reaproveita o valor por hora da última', () => {
    const p = newProposal([base()], NOW)
    expect(p).toMatchObject({
      number: '2026-002',
      issuedAt: '2026-12-15',
      validUntil: '2027-01-14',
      hourlyRate: 160,
    })
  })

  it('por hora: horas × valor, com entrada', () => {
    expect(proposalTotals(base({ entryPercent: 30 }))).toEqual({
      hours: 120,
      total: 19200,
      entry: 5760,
      remaining: 13440,
      stepAmounts: [3840, 15360],
    })
  })

  it('por etapa soma os valores digitados; valor fixo ignora as etapas', () => {
    expect(proposalTotals(base({ billing: 'steps' })).total).toBe(17000.5)
    const fixed = proposalTotals(base({ billing: 'fixed', fixedAmount: 14000 }))
    expect(fixed.total).toBe(14000)
    expect(fixed.stepAmounts).toEqual([null, null])
    expect(fixed.hours).toBe(120)
  })

  it('enviada com validade vencida aparece como expirada', () => {
    expect(proposalState({ status: 'sent', validUntil: '2026-12-01' }, '2026-12-15')).toBe('expired')
    expect(proposalState({ status: 'sent', validUntil: '2026-12-15' }, '2026-12-15')).toBe('sent')
    expect(proposalState({ status: 'approved', validUntil: '2026-01-01' }, '2026-12-15')).toBe('approved')
  })

  it('duplicar volta a rascunho com número novo e sem vínculo com as Horas', () => {
    const original = base({ status: 'approved', hoursProjectId: 'p-1', title: 'Portal' })
    const copy = duplicateProposal(original, [original], NOW)
    expect(copy).toMatchObject({
      status: 'draft',
      number: '2026-002',
      hoursProjectId: null,
      title: 'Portal (cópia)',
    })
    expect(copy.id).not.toBe(original.id)
    expect(copy.steps[0].id).not.toBe('a')
  })

  it('normalizar descarta lixo, repetidos e valores inválidos', () => {
    const p = base()
    const file = normalizeProposals({
      proposals: [
        p,
        p,
        null,
        { id: 'x', status: 'hack', billing: 9, hourlyRate: -5, steps: [1, { title: 'ok' }] },
      ],
    })
    expect(file.proposals).toHaveLength(2)
    expect(file.proposals[1]).toMatchObject({ status: 'draft', billing: 'hourly', hourlyRate: 0 })
    expect(file.proposals[1].steps).toHaveLength(1)
    expect(normalizeProposals('nada').proposals).toEqual([])
  })

  it('guarda o dia da aprovação; as aprovadas antigas usam o da emissão', () => {
    const { proposals } = normalizeProposals({
      proposals: [
        base({ id: 'a', status: 'approved', issuedAt: '2026-10-01', approvedAt: '2026-10-14' }),
        { ...base({ id: 'b', status: 'approved', issuedAt: '2026-10-01' }), approvedAt: undefined },
        base({ id: 'c', status: 'sent', approvedAt: '2026-10-14' }),
      ],
    })
    expect(proposals.map((p) => p.approvedAt)).toEqual(['2026-10-14', '2026-10-01', ''])
    expect(duplicateProposal(proposals[0], proposals, NOW).approvedAt).toBe('')
  })

  it('linhas e nome de arquivo', () => {
    expect(linesOf('- um\n\n• dois\n  três ')).toEqual(['um', 'dois', 'três'])
    expect(proposalFileName({ number: '2026-014', title: 'Portal: guias/lote?' })).toBe(
      '2026-014 Portal guias lote',
    )
  })
})

it('horas aprovadas ligadas ao projeto das Horas', () => {
  const base = newProposal([])
  const step = (hours: number) => ({ id: `s${hours}`, title: 'x', description: '', hours, amount: null })
  const list = [
    { ...base, id: 'a', status: 'approved' as const, hoursProjectId: 'p1', steps: [step(10), step(5)] },
    { ...base, id: 'b', status: 'sent' as const, hoursProjectId: 'p1', steps: [step(40)] },
    { ...base, id: 'c', status: 'approved' as const, hoursProjectId: 'p2', steps: [step(7)] },
  ]
  expect(approvedHoursFor(list, 'p1')).toBe(15)
  expect(approvedHoursFor(list, 'p3')).toBe(0)
})
