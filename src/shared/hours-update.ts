/** "Atualizar horas" guiado: o app levanta os dias, o assistente só escreve títulos e descrições. */

export interface HoursUpdateSource {
  kind: 'git' | 'claude'
  label: string
  count: number
}

export interface HoursUpdateDay {
  /** AAAA-MM-DD */
  date: string
  /** Sugestão: o dia típico do projeto. O usuário ajusta. */
  minutes: number | null
  title: string
  details: string
  commits: number
  requests: number
}

export interface HoursUpdateDraft {
  /** Identifica o levantamento guardado no processo principal (para o assistente escrever). */
  token: string
  projectId: string
  projectName: string
  tracksHours: boolean
  /** Último dia já lançado no projeto (null se ainda não há lançamentos). */
  lastEntry: string | null
  since: string
  until: string
  sources: HoursUpdateSource[]
  warnings: string[]
  days: HoursUpdateDay[]
  /** Há chave e modelo para o assistente escrever os textos. */
  canWrite: boolean
}

export interface HoursUpdateWritten {
  days: Array<Pick<HoursUpdateDay, 'date' | 'title' | 'details'>>
  model: string
}

export interface HoursUpdateSaveItem {
  date: string
  title: string
  details: string
  /** Texto de duração, lido pelo mesmo leitor da tela ("7h", "7:30"). */
  duration: string
}

export interface HoursUpdateSaved {
  created: number
  errors: string[]
}

const pad = (n: number): string => String(n).padStart(2, '0')

export function isoOf(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Dia seguinte a uma data AAAA-MM-DD. */
export function nextDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  return isoOf(new Date(y, m - 1, d + 1))
}

/**
 * Período a levantar: do dia seguinte ao último lançamento até hoje.
 * Sem lançamentos, começa no primeiro dia do mês; nunca volta mais de 62 dias.
 */
export function updatePeriod(lastEntry: string | null, today: string): { since: string; until: string } {
  const [y, m, d] = today.split('-').map(Number)
  const floor = isoOf(new Date(y, m - 1, d - 61))
  let since = lastEntry ? nextDay(lastEntry) : `${today.slice(0, 7)}-01`
  if (since < floor) since = floor
  return { since, until: today }
}

/** Mediana dos minutos dos dias de trabalho; sem histórico, 8 h. */
export function typicalMinutes(minutes: Array<number | null>): number {
  const list = minutes.filter((m): m is number => typeof m === 'number' && m > 0).sort((a, b) => a - b)
  if (list.length === 0) return 8 * 60
  const mid = list[Math.floor(list.length / 2)]
  return Math.round(mid / 30) * 30 || 60
}

const CLEAN_TAG = /^\[[^\]]{1,80}\]\s*/
/** "feat(api): ", "fix: ", "chore!: " — prefixos de commit que não dizem nada ao cliente. */
const CONVENTIONAL =
  /^(feat|fix|chore|refactor|test|tests|docs|style|perf|build|ci|wip)(\([^)]{0,40}\))?!?:\s*/i

/** Sem o assistente: título do primeiro commit (ou pedido) e a lista do dia como descrição. */
export function fallbackText(commits: string[], requests: string[]): { title: string; details: string } {
  const items = [...commits, ...requests]
    .map((t) => t.replace(CLEAN_TAG, '').replace(CONVENTIONAL, '').trim())
    .filter(Boolean)
  const unique = [...new Set(items)]
  const first = unique[0] ?? 'Trabalho no projeto'
  const title = first.length > 80 ? `${first.slice(0, 77).trimEnd()}…` : first
  const details = unique
    .slice(0, 6)
    .map((t) => `- ${t.length > 160 ? `${t.slice(0, 157).trimEnd()}…` : t}`)
    .join('\n')
  return { title: title.charAt(0).toUpperCase() + title.slice(1), details }
}
