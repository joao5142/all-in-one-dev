/** "agora", "há 5 min", "há 2 h", "ontem", "12 dez". */
export function relativeTime(ms: number, now = Date.now()): string {
  const diff = now - ms
  const min = 60_000
  const hour = 60 * min
  const day = 24 * hour
  if (diff < min) return 'agora'
  if (diff < hour) return `há ${Math.floor(diff / min)} min`
  if (diff < day) return `há ${Math.floor(diff / hour)} h`
  if (diff < 2 * day) return 'ontem'
  if (diff < 7 * day) return `há ${Math.floor(diff / day)} dias`
  return new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
}

/** 1500 -> "25:00" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Data local AAAA-MM-DD (não UTC, para o "dia" bater com o relógio do usuário). */
export function localDay(date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
