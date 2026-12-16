import { describe, expect, it } from 'vitest'
import {
  applyEntryInput,
  applyProjectInput,
  budgetStatus,
  businessDates,
  dayLabel,
  entryDateLabel,
  folderNameFor,
  formatDuration,
  formatMoney,
  isValidDate,
  monthLabel,
  normalizeConfig,
  normalizeEntries,
  parseDuration,
  parseMoney,
  shiftMonth,
  summarizeMonth,
  type HoursEntry,
  type HoursProject,
} from './hours'

const project = (patch: Partial<HoursProject> = {}): HoursProject => ({
  ...applyProjectInput({ name: 'Acme Rio', hourlyRate: 82, service: 'Full Stack' }),
  folder: 'Acme Rio',
  ...patch,
})
const entry = (input: Record<string, unknown>): HoursEntry => applyEntryInput(input, 'user')

describe('datas', () => {
  it('valida datas reais', () => {
    expect(isValidDate('2026-11-30')).toBe(true)
    expect(isValidDate('2026-11-31')).toBe(false)
    expect(isValidDate('30/11/2026')).toBe(false)
  })
  it('rotula dia e mês em português', () => {
    expect(dayLabel('2026-11-30')).toBe('seg 30/11')
    expect(monthLabel('2026-11')).toBe('Novembro 2026')
    expect(entryDateLabel({ date: '2026-11-02', endDate: '2026-11-06' })).toBe('seg 02/11 a sex 06/11')
  })
  it('vira o ano ao trocar de mês', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
  })
  it('conta só dias úteis em períodos', () => {
    expect(businessDates('2026-11-02', '2026-11-06')).toHaveLength(5)
    expect(businessDates('2026-11-06', '2026-11-09')).toEqual(['2026-11-06', '2026-11-09'])
    expect(businessDates('2026-11-07', null)).toEqual(['2026-11-07'])
  })
})

describe('horas e dinheiro', () => {
  it('lê vários formatos de duração', () => {
    expect(parseDuration('1:30')).toBe(90)
    expect(parseDuration('1h30')).toBe(90)
    expect(parseDuration('8h')).toBe(480)
    expect(parseDuration('90m')).toBe(90)
    expect(parseDuration('1,5')).toBe(90)
    expect(parseDuration('  ')).toBeNull()
    expect(() => parseDuration('muito')).toThrow()
  })
  it('formata duração e dinheiro', () => {
    expect(formatDuration(1440)).toBe('24:00')
    expect(formatMoney(1968)).toBe('R$ 1.968,00')
    expect(formatMoney(1234567.5)).toBe('R$ 1.234.567,50')
  })
  it('lê dinheiro com vírgula ou ponto', () => {
    expect(parseMoney('R$ 1.968,50')).toBe(1968.5)
    expect(parseMoney('82')).toBe(82)
    expect(parseMoney('82.5')).toBe(82.5)
    expect(parseMoney('')).toBeNull()
  })
})

describe('lançamentos', () => {
  it('exige data e título, e preenche o resto', () => {
    expect(() => entry({ title: 'x' })).toThrow(/data/)
    expect(() => entry({ date: '2026-11-09' })).toThrow(/o que foi feito/)
    const e = entry({ date: '2026-11-09', title: ' Compose local ', minutes: '8h' })
    expect(e).toMatchObject({
      title: 'Compose local',
      minutes: 480,
      kind: 'work',
      origin: 'user',
      endDate: null,
    })
  })
  it('férias não precisam de título e o período fica no mesmo mês', () => {
    expect(entry({ date: '2026-11-02', endDate: '2026-11-06', kind: 'vacation' }).title).toBe('Férias')
    expect(() => entry({ date: '2026-11-30', endDate: '2026-12-02', kind: 'vacation' })).toThrow(
      /dentro de um mês/,
    )
  })
  it('edição mantém quem criou e registra quem editou', () => {
    const base = applyEntryInput({ date: '2026-11-09', title: 'A' }, 'user')
    const edited = applyEntryInput({ details: 'mais detalhes' }, 'claude', base)
    expect(edited).toMatchObject({ id: base.id, title: 'A', origin: 'user', lastEditor: 'claude' })
    expect(edited.details).toBe('mais detalhes')
  })
})

describe('resumo do mês', () => {
  const entries = [
    entry({ date: '2026-11-02', endDate: '2026-11-06', kind: 'vacation' }),
    entry({ date: '2026-11-09', title: 'a', minutes: 480 }),
    entry({ date: '2026-11-10', title: 'b', minutes: 480 }),
    entry({ date: '2026-11-11', title: 'c', minutes: 480 }),
  ]
  it('por hora: soma horas e valor', () => {
    expect(summarizeMonth(project(), entries)).toEqual({
      entries: 4,
      workedDays: 3,
      vacationDays: 5,
      minutes: 1440,
      amount: 1968,
    })
  })
  it('valor fixo: o valor não depende das horas', () => {
    const fixed = project({ billing: 'fixed', fixedAmount: 5000 })
    expect(summarizeMonth(fixed, entries)).toMatchObject({ minutes: 0, amount: 5000, workedDays: 3 })
    expect(summarizeMonth({ ...fixed, trackHours: true }, entries).minutes).toBe(1440)
  })
  it('resumo no PDF: ligado por padrão, e a escolha fica guardada', () => {
    const base = applyProjectInput({ name: 'Site' })
    expect(base.showSummaryInPdf).toBe(true)
    const off = applyProjectInput({ showSummaryInPdf: false }, { ...base, folder: 'Site' })
    expect(off.showSummaryInPdf).toBe(false)
    expect(applyProjectInput({ name: 'Site 2' }, { ...off, folder: 'Site' }).showSummaryInPdf).toBe(false)
  })
  it('só registro: sem valor', () => {
    expect(summarizeMonth(project({ billing: 'log' }), entries).amount).toBeNull()
  })
})

describe('arquivos editados à mão', () => {
  it('aproveita o que dá e ignora o resto', () => {
    const config = normalizeConfig({ projects: [{ id: 'p1', name: 'Site' }, { name: 'sem id' }, 7] })
    expect(config.projects).toHaveLength(1)
    expect(config.projects[0]).toMatchObject({ id: 'p1', folder: 'Site', billing: 'hourly' })
    expect(config.branding.brand).toBe('joao.dev')

    const list = normalizeEntries(
      {
        entries: [
          { id: 'b', date: '2026-11-10', title: 'depois' },
          { id: 'a', date: '2026-11-09', title: 'antes', origin: 'claude' },
          { date: '2026-12-01', title: 'outro mês' },
          { title: 'sem data' },
        ],
      },
      '2026-11',
    )
    expect(list.map((e) => e.id)).toEqual(['a', 'b'])
    expect(list[0].origin).toBe('claude')
  })
  it('gera nome de pasta seguro', () => {
    expect(folderNameFor('Cliente: A/B?  ')).toBe('Cliente A B')
    expect(folderNameFor('...')).toBe('Projeto')
  })
})

describe('horas orçadas', () => {
  it('nível conforme o uso: ok, aviso em 80% e estourado', () => {
    expect(budgetStatus(60 * 10, null)).toBeNull()
    expect(budgetStatus(60 * 10, 20)).toMatchObject({ spentHours: 10, ratio: 0.5, level: 'ok' })
    expect(budgetStatus(60 * 16, 20)?.level).toBe('warn')
    expect(budgetStatus(60 * 20, 20)?.level).toBe('over')
  })

  it('o projeto guarda as horas orçadas e aceita vírgula; vazio volta para a proposta', () => {
    const p = applyProjectInput({ name: 'X', budgetHours: '12,5' })
    expect(p.budgetHours).toBe(12.5)
    expect(applyProjectInput({ budgetHours: '' }, { ...p, folder: 'x' }).budgetHours).toBeNull()
    expect(() => applyProjectInput({ name: 'X', budgetHours: -1 })).toThrow(/orçadas/)
  })
})
