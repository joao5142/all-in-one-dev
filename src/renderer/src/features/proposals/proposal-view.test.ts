import { describe, expect, it } from 'vitest'
import { newProposal, type Proposal } from '@shared/proposals'
import { approvalYears, compactMoney, groupProposals, isUrgent, missingParts, missingText, nextStep, reminderLink, sumOf, validityText, yearFigures } from './proposal-view' // prettier-ignore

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

describe('o ano e o próximo passo', () => {
  const fixed = (id: string, value: number, patch: Partial<Proposal>): Proposal =>
    make({
      id,
      number: id,
      title: id,
      client: 'Horus',
      billing: 'fixed',
      fixedAmount: value,
      steps: [{ id: 's', title: 'Etapa', description: '', hours: null, amount: null }],
      ...patch,
    })
  const list = [
    fixed('a', 1000, { status: 'approved', issuedAt: '2026-05-20', approvedAt: '2026-06-02' }),
    fixed('b', 2000, { status: 'approved', issuedAt: '2025-12-20', approvedAt: '2026-06-10' }),
    fixed('c', 4000, { status: 'approved', issuedAt: '2025-01-20', approvedAt: '2025-02-10' }),
    fixed('d', 8000, { status: 'sent', issuedAt: '2026-12-01', validUntil: '2027-01-10' }),
    fixed('e', 9000, { status: 'sent', issuedAt: '2026-11-01', validUntil: '2026-12-01' }),
    fixed('f', 9000, { status: 'rejected', issuedAt: '2025-11-01' }),
  ]

  it('soma pelo mês da aprovação, não pelo da emissão', () => {
    const y = yearFigures(list, '2026', today)
    expect(y.months.map((v, i) => [i + 1, v]).filter(([, v]) => v)).toEqual([[6, 3000]])
    expect([y.total, y.pending, y.approved.length, y.decided]).toEqual([3000, 8000, 2, 3])
    const before = yearFigures(list, '2025', today)
    expect([before.total, before.pending, before.approved.length, before.decided]).toEqual([4000, 0, 1, 2])
    expect(approvalYears(list, '2027-01-02')).toEqual(['2027', '2026', '2025'])
  })

  it('escreve valores curtos em cima das barras', () => {
    expect([800, 1000, 9600, 31_200, 999_600, 1_250_000].map(compactMoney)).toEqual([
      '800',
      '1 mil',
      '9,6 mil',
      '31 mil',
      '1 mi',
      '1,3 mi',
    ])
  })

  it('destaca primeiro o que vence, depois o que pode ser enviado', () => {
    const urgent = fixed('u', 1, { status: 'sent', validUntil: '2026-12-26' })
    const ready = fixed('r', 1, { status: 'draft' })
    const empty = make({ id: 'v', status: 'draft' })
    const kind = (l: Proposal[]) => nextStep(l, today)?.kind
    expect(nextStep([...list, ready, urgent], today)).toMatchObject({
      kind: 'urgent',
      text: 'Horus tem mais 3 dias para responder',
    })
    expect(kind([...list, ready])).toBe('ready')
    expect(nextStep([...list, empty], today)?.text).toBe('Horus tem até 10/01 para responder')
    expect(kind([empty])).toBe('incomplete')
    expect(kind(list.slice(0, 1))).toBe('project')
    // Aprovada de outro ano sem projeto não fica pedindo para sempre.
    expect(kind(list.slice(2, 3))).toBeUndefined()
  })

  it('escreve a cobrança para o endereço que estiver na proposta', () => {
    const p = fixed('2026-013', 1, {
      title: 'App & site',
      contact: 'A/C: Bia <bia@horus.com.br>',
      validUntil: '2026-12-26',
    })
    const url = new URL(reminderLink(p))
    expect(decodeURIComponent(url.pathname)).toBe('bia@horus.com.br')
    expect(url.searchParams.get('subject')).toBe('Proposta nº 2026-013: App & site')
    expect(url.searchParams.get('body')).toContain('Ela vale até 26/12/2026.')
    // Título com cara de parâmetro não acrescenta destinatário.
    const sneaky = new URL(reminderLink({ ...p, contact: '', title: 'x&bcc=y@z.com' }))
    expect([sneaky.pathname, sneaky.searchParams.get('bcc')]).toEqual(['', null])
  })
})
