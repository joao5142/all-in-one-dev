import { describe, expect, it } from 'vitest'
import {
  computeStreak,
  remainingSeconds,
  todayStats,
  treeStage,
  type ForestEntry,
  formatMinutes,
  parseTaskInput,
} from './focus-logic'

const at = (y: number, m: number, d: number, h = 12): string => new Date(y, m - 1, d, h).toISOString()

describe('focus-logic', () => {
  it('conta dias seguidos com árvore, ignorando árvores mortas', () => {
    const entries: ForestEntry[] = [
      { date: at(2026, 12, 12), minutes: 25, kind: 'tree' },
      { date: at(2026, 12, 13), minutes: 25, kind: 'tree' },
      { date: at(2026, 12, 14), minutes: 25, kind: 'tree' },
      { date: at(2026, 12, 10), minutes: 0, kind: 'dead' },
    ]
    expect(computeStreak(entries, new Date(2026, 11, 14, 18))).toBe(3)
  })

  it('mantém a sequência se ainda não focou hoje', () => {
    const entries: ForestEntry[] = [{ date: at(2026, 12, 13), minutes: 25, kind: 'tree' }]
    expect(computeStreak(entries, new Date(2026, 11, 14, 9))).toBe(1)
    expect(computeStreak(entries, new Date(2026, 11, 16, 9))).toBe(0)
  })

  it('soma árvores e minutos de hoje', () => {
    const entries: ForestEntry[] = [
      { date: at(2026, 12, 14, 9), minutes: 25, kind: 'tree' },
      { date: at(2026, 12, 14, 11), minutes: 50, kind: 'tree' },
      { date: at(2026, 12, 13), minutes: 25, kind: 'tree' },
    ]
    expect(todayStats(entries, new Date(2026, 11, 14, 18))).toEqual({ trees: 2, minutes: 75 })
  })

  it('estágios da árvore e segundos restantes', () => {
    expect(treeStage(0)).toBe(0)
    expect(treeStage(0.5)).toBe(2)
    expect(treeStage(1)).toBe(4)
    expect(remainingSeconds(10_500, 0)).toBe(11)
    expect(remainingSeconds(0, 5000)).toBe(0)
  })
  it('lê #tag e !prioridade do campo único de tarefa', () => {
    expect(parseTaskInput('Revisar PR #backend #metas_cursos !alta')).toEqual({
      text: 'Revisar PR',
      tags: ['backend', 'metas cursos'],
      priority: 'alta',
    })
    expect(parseTaskInput('Ler capítulo 3 !média')).toEqual({
      text: 'Ler capítulo 3',
      tags: [],
      priority: 'media',
    })
    expect(parseTaskInput('C# e F# na prática')).toEqual({
      text: 'C# e F# na prática',
      tags: [],
      priority: null,
    })
    expect(parseTaskInput('#estudos')).toEqual({ text: '', tags: ['estudos'], priority: null })
  })
  it('formata minutos de foco', () => {
    expect(formatMinutes(0)).toBe('0 min')
    expect(formatMinutes(45)).toBe('45 min')
    expect(formatMinutes(100)).toBe('1h40')
    expect(formatMinutes(120)).toBe('2h')
  })
})
