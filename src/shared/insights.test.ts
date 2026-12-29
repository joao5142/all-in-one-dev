import { describe, expect, it } from 'vitest'
import {
  brazilHolidays,
  coveredDates,
  easter,
  monthGaps,
  openBusinessDays,
  previousWorkday,
  proposalProgress,
} from './insights'
import { newProposal } from './proposals'

describe('feriados', () => {
  it('Páscoa e móveis', () => {
    expect(easter(2026).toDateString()).toBe(new Date(2026, 3, 5).toDateString())
    const h = brazilHolidays(2026)
    expect(h.get('2026-04-03')?.name).toBe('Sexta-feira Santa')
    expect(h.get('2026-02-17')).toEqual({ name: 'Carnaval', optional: true })
    expect(h.get('2026-06-04')?.name).toBe('Corpus Christi')
    expect(h.get('2026-11-20')?.name).toBe('Consciência Negra')
    expect(brazilHolidays(2023).has('2023-11-20')).toBe(false)
  })
})

describe('dias sem lançamento', () => {
  it('conta dias úteis até hoje, pula feriado e respeita períodos', () => {
    const g = monthGaps(
      '2026-11',
      [
        { date: '2026-11-03', endDate: null },
        { date: '2026-11-04', endDate: '2026-11-06' },
      ],
      '2026-11-12',
    )
    // úteis até 12/11: 2,3,4,5,6,9,10,11,12; 2/11 é Finados
    expect(g.holidays).toEqual([{ date: '2026-11-02', name: 'Finados' }])
    expect(g.businessDays).toBe(8)
    expect(g.covered).toBe(4)
    expect(g.missing.map((m) => m.date)).toEqual(['2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12'])
  })

  it('mês passado inteiro, ponto facultativo com nota e mês futuro vazio', () => {
    const g = monthGaps('2026-02', [], '2026-12-15')
    expect(g.missing.find((m) => m.date === '2026-02-16')?.note).toMatch(/Carnaval/)
    expect(g.businessDays).toBe(20)
    expect(monthGaps('2027-01', [], '2026-12-15').missing).toEqual([])
  })
})

describe('o que falta lançar num período', () => {
  it('um período de férias cobre cada dia corrido dele', () => {
    const covered = coveredDates([
      { date: '2026-12-01', endDate: null },
      { date: '2026-12-04', endDate: '2026-12-07' },
    ])
    expect([...covered]).toEqual(['2026-12-01', '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07'])
  })

  it('dias úteis abertos: até hoje, sem fim de semana, sem feriado nacional e fora do que já foi visto', () => {
    // Natal (25, sexta) é feriado; 26 e 27 são fim de semana; hoje é 29.
    expect(openBusinessDays('2026-12-21', '2026-12-31', '2026-12-29', new Set(['2026-12-22']))).toEqual([
      '2026-12-21',
      '2026-12-23',
      '2026-12-24',
      '2026-12-28',
      '2026-12-29',
    ])
    expect(openBusinessDays('2026-12-30', '2026-12-31', '2026-12-29', new Set())).toEqual([])
    // Virada de ano: 1º de janeiro também é feriado.
    expect(openBusinessDays('2026-12-31', '2027-01-04', '2027-01-10', new Set())).toEqual([
      '2026-12-31',
      '2027-01-04',
    ])
  })
})

describe('proposta x realizado e standup', () => {
  it('compara horas estimadas e lançadas', () => {
    const p = { ...newProposal([]), number: '2026-001', title: 'Portal', hourlyRate: 160 }
    p.steps = [
      { ...p.steps[0], hours: 60 },
      { ...p.steps[0], id: 's2', hours: 40 },
    ]
    expect(proposalProgress(p, 85 * 60)).toMatchObject({
      estimatedHours: 100,
      loggedHours: 85,
      percent: 85,
      level: 'atencao',
      loggedValue: 13600,
    })
    expect(proposalProgress(p, 120 * 60).level).toBe('estourou')
    expect(proposalProgress({ ...p, steps: [] }, 60).level).toBe('sem-estimativa')
  })

  it('dia útil anterior pula fim de semana e feriado', () => {
    expect(previousWorkday('2026-12-14')).toBe('2026-12-11')
    expect(previousWorkday('2026-12-15')).toBe('2026-12-14')
    expect(previousWorkday('2026-12-28')).toBe('2026-12-24')
    expect(previousWorkday('2026-04-06')).toBe('2026-04-02')
  })
})
