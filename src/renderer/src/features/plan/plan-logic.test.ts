import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/persist-storage', () => ({ persistStorage: undefined }))
vi.mock('@/lib/api', () => ({ api: {} }))
const L = await import('./plan-logic')
const { toggleTask } = await import('../focus/stores/tasks-store')
const { minutesOn } = await import('../focus/lib/focus-logic')

const TODAY = '2026-12-23' // quarta
const fronts = [
  { id: 'p', name: 'Portal do cliente', tone: 0, hoursProject: null, outcomes: {} },
  { id: 'r', name: 'Roteriê', tone: 1, hoursProject: null, outcomes: {} },
  { id: 'v', name: 'Velho', tone: 2, hoursProject: null, outcomes: {}, archived: true },
]
const parse = (s: string) => L.parsePlanInput(s, TODAY, fronts)

describe('calendário', () => {
  it('semana, títulos e viradas de mês e ano', () => {
    expect(L.mondayOf(TODAY)).toBe('2026-12-21')
    expect(L.mondayOf('2026-12-27')).toBe('2026-12-21')
    expect(L.dayTitle(TODAY)).toBe('Quarta, 23 de dezembro')
    expect(L.weekTitle('2026-12-21')).toBe('21 a 27 de dezembro')
    expect(L.weekTitle('2026-12-28')).toBe('28 de dezembro a 3 de janeiro')
    expect(L.relativeDay('2026-12-24', TODAY)).toBe('amanhã')
    expect(L.relativeDay('2026-12-28', TODAY)).toBe('seg 28/12')
  })
  it('feriados nacionais, fixos e o que muda de data', () => {
    expect(L.holidayOf('2026-12-25')).toBe('Natal')
    expect(L.holidayOf('2026-04-03')).toBe('Sexta-feira Santa')
    expect(L.holidayOf('2027-03-26')).toBe('Sexta-feira Santa')
    expect(L.holidayOf(TODAY)).toBeNull()
  })
  it('próximo dia útil pula feriado e fim de semana', () => {
    expect(L.nextWorkday(TODAY)).toBe('2026-12-24')
    expect(L.nextWorkday('2026-12-24')).toBe('2026-12-28')
  })
  it('tempo do dia: comum, folga e ajustado', () => {
    const c = { perDay: 360, days: { '2026-12-24': 240, '2026-12-26': 120 } }
    expect([TODAY, '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'].map((d) => L.capacityOf(d, c))).toEqual([360, 240, 0, 120, 0]) // prettier-ignore
  })
  it('fim de semana: sábado, ou domingo quando o sábado passou', () => {
    expect(L.weekendDrop('2026-12-21', TODAY)).toBe('2026-12-26')
    expect(L.weekendDrop('2026-12-21', '2026-12-27')).toBe('2026-12-27')
  })
})

describe('campo único', () => {
  it('duração, dia e frente', () => {
    expect(parse('revisar contrato 45min amanhã #portal')).toEqual({
      text: 'revisar contrato',
      tags: [],
      priority: null,
      minutes: 45,
      day: '2026-12-24',
      front: 'p',
    })
  })
  it.each([
    ['tela de login 1h30', { text: 'tela de login', minutes: 90 }],
    ['tela de login 2h para hoje', { text: 'tela de login', minutes: 120, day: TODAY }],
    ['ligar na segunda', { text: 'ligar', day: '2026-12-28' }],
    ['ligar para o Rafael sexta', { text: 'ligar para o Rafael', day: '2026-12-25' }],
    ['reunião quarta', { text: 'reunião', day: '2026-12-30' }],
    ['pagar guia dia 30', { text: 'pagar guia', day: '2026-12-30' }],
    ['pagar guia 05/01', { text: 'pagar guia', day: '2027-01-05' }],
    ['depois de amanhã testar', { text: 'testar', day: '2026-12-25' }],
    ['testar à tarde', { text: 'testar', part: 'afternoon' }],
    ['planejar a semana toda segunda', { text: 'planejar a semana', day: '2026-12-28', weekly: 1 }],
    ['lançar horas toda semana', { text: 'lançar horas', day: TODAY, weekly: 3 }],
    ['corrigir #roterie #app !alta', { text: 'corrigir', front: 'r', tags: ['app'], priority: 'alta' }],
  ])('%s', (input, want) => expect(parse(input)).toMatchObject(want))
  it.each([
    'escrever a segunda versão do texto',
    'ter reunião com o time',
    'atualizar para o Node 24',
    'comprar 3 monitores',
    'publicar versão 1.6',
    'migrar tabela de 500m linhas para h2',
  ])('não inventa: %s', (input) => {
    const p = parse(input)
    expect(p.day).toBeUndefined()
    expect(p.weekly).toBeUndefined()
  })
  it('frente arquivada vira tag, e data que não existe fica no texto', () => {
    expect(parse('x #velho').tags).toEqual(['velho'])
    expect(parse('entregar 45/13').text).toBe('entregar 45/13')
  })
})

describe('tarefas', () => {
  const task = { id: 'a', text: 'Planejar', priority: 'media' as const, tags: [], done: false, createdAt: '' }
  const now = new Date(2026, 11, 23, 10)
  it('concluir guarda quando; reabrir limpa', () => {
    const done = toggleTask([task], 'a', now)
    expect(done).toHaveLength(1)
    expect(done[0]).toMatchObject({ done: true, doneAt: now.toISOString() })
    expect(toggleTask(done, 'a', now)[0]!.doneAt).toBeUndefined()
  })
  it('a que repete deixa a próxima pronta, uma vez só, e no dia certo mesmo atrasada', () => {
    const weekly = { ...task, day: '2026-12-07', weekly: 1, logged: true }
    const done = toggleTask([weekly], 'a', now)
    expect(done[1]).toMatchObject({ day: '2026-12-28', done: false, repeats: 'a', weekly: 1 })
    expect(done[1]!.logged).toBeUndefined()
    const reopened = toggleTask(done, 'a', now)
    expect(reopened).toHaveLength(1)
    expect(toggleTask(reopened, 'a', now)).toHaveLength(2)
  })
  it('progresso da categoria conta só a semana', () => {
    const at = (id: string, day: string, done = false) => ({
      ...task,
      id,
      day,
      done,
      front: 'p',
      minutes: 30,
    })
    const tasks = [at('1', '2026-12-21', true), at('2', '2026-12-27'), at('3', '2026-12-28')]
    expect(L.frontProgress(tasks, 'p', '2026-12-21')).toEqual({ done: 1, total: 2, minutes: 60 })
  })
  it('divide o tempo por categoria; o que não tem, ou foi apagada, fica no fim', () => {
    const at = (id: string, front: string | undefined, minutes?: number) => ({ ...task, id, front, minutes })
    const tasks = [at('1', undefined, 20), at('2', 'r', 60), at('3', 'p', 30), at('4', 'apagada', 10), at('5', 'p')] // prettier-ignore
    expect(L.timeByFront(tasks, fronts)).toEqual([
      { front: 'p', minutes: 30 },
      { front: 'r', minutes: 60 },
      { front: '', minutes: 30 },
    ])
  })
  it('tempo de foco por tarefa e dia', () => {
    const e = (minutes: number, taskId: string, kind: 'tree' | 'dead' = 'tree') => ({ date: now.toISOString(), minutes, kind, taskId }) // prettier-ignore
    expect(minutesOn([e(25, 'a'), e(25, 'a'), e(25, 'b'), e(0, 'a', 'dead')], 'a', TODAY)).toBe(50)
  })
})
