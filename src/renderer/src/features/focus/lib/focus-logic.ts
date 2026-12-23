import { localDay } from '@/lib/time'

export interface ForestEntry {
  /** ISO da conclusão. */
  date: string
  minutes: number
  kind: 'tree' | 'dead'
  task?: string
  taskId?: string
}

/** Minutos de foco completo numa tarefa, num dia. */
export function minutesOn(entries: ForestEntry[], taskId: string, day: string): number {
  return entries
    .filter((e) => e.taskId === taskId && e.kind === 'tree' && localDay(new Date(e.date)) === day)
    .reduce((sum, e) => sum + e.minutes, 0)
}

/** Dias seguidos (terminando hoje ou ontem) com pelo menos uma árvore viva. */
export function computeStreak(entries: ForestEntry[], today = new Date()): number {
  const days = new Set(entries.filter((e) => e.kind === 'tree').map((e) => localDay(new Date(e.date))))
  const cursor = new Date(today)
  if (!days.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1)
  let count = 0
  while (days.has(localDay(cursor))) {
    count++
    cursor.setDate(cursor.getDate() - 1)
  }
  return count
}

export function todayStats(entries: ForestEntry[], today = new Date()) {
  const day = localDay(today)
  const trees = entries.filter((e) => e.kind === 'tree' && localDay(new Date(e.date)) === day)
  return { trees: trees.length, minutes: trees.reduce((sum, e) => sum + e.minutes, 0) }
}

/** Estágio da árvore (0 semente … 4 árvore grande) pelo progresso 0..1. */
export function treeStage(progress: number): 0 | 1 | 2 | 3 | 4 {
  if (progress < 0.05) return 0
  if (progress < 0.25) return 1
  if (progress < 0.55) return 2
  if (progress < 0.85) return 3
  return 4
}

/** Segundos restantes de um timer, dado o fim previsto. */
export function remainingSeconds(endsAt: number, now: number): number {
  return Math.max(0, Math.ceil((endsAt - now) / 1000))
}

export type TaskPriority = 'alta' | 'media' | 'baixa'

/**
 * Lê o campo único de nova tarefa: "#tag" vira tag e "!alta", "!media"/"!média"
 * ou "!baixa" vira prioridade. O resto é o texto. Tags podem ter espaços com
 * hífen ou sublinhado ("#metas_cursos" → "metas cursos").
 */
export function parseTaskInput(input: string): {
  text: string
  tags: string[]
  priority: TaskPriority | null
} {
  const tags: string[] = []
  let priority: TaskPriority | null = null
  const text = input
    .replace(/(^|\s)!(alta|m[eé]dia|baixa)\b/giu, (_m, lead: string, p: string) => {
      const key = p.toLowerCase()
      priority = key === 'alta' ? 'alta' : key === 'baixa' ? 'baixa' : 'media'
      return lead
    })
    .replace(/(^|\s)#([\p{L}\d_-]+)/gu, (_m, lead: string, tag: string) => {
      const clean = tag.replace(/[_-]+/g, ' ').trim().toLowerCase()
      if (clean && !tags.includes(clean)) tags.push(clean)
      return lead
    })
    .replace(/\s+/g, ' ')
    .trim()
  return { text, tags, priority }
}

/** Minutos em "1h40", "45 min" ou "0 min". */
export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}
