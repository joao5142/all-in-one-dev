import { extOf, stripExt, type LibraryEntry } from '@shared/library'
import { localDay } from '@/lib/time'

export const NOTE_EXTENSIONS = [
  'md',
  'markdown',
  'txt',
  'json',
  'sql',
  'js',
  'ts',
  'tsx',
  'html',
  'xml',
  'css',
  'yaml',
  'yml',
  'py',
  'sh',
  'cs',
  'java',
  'go',
]

export type NoteKind = 'markdown' | 'text' | 'code'

export function noteKind(name: string): NoteKind {
  const ext = extOf(name)
  if (ext === 'md' || ext === 'markdown') return 'markdown'
  if (ext === 'txt' || ext === '') return 'text'
  return 'code'
}

/** Nome na lista: sem ".md" nem ".txt", que não dizem nada; nas de código, a extensão importa. */
export const noteLabel = (name: string): string => (noteKind(name) === 'code' ? name : stripExt(name))

const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric' })
const tidy = (text: string): string => text.replace(/ de /g, ' ').replace(/\./g, '')

/** Data curta: "10:12", "ontem", "3 dez" ou "nov 2025". */
export function noteDate(ms: number, now = new Date()): string {
  const date = new Date(ms)
  const day = localDay(date)
  if (day === localDay(now)) return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (day === localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'ontem'
  return tidy((date.getFullYear() === now.getFullYear() ? dayMonth : monthYear).format(date))
}

/** Notas que passam na busca e na tag. */
export function filterNotes(
  entries: LibraryEntry[],
  query: string,
  tag: string | null,
  match: (text: string, query: string) => boolean,
): LibraryEntry[] {
  return entries.filter(
    (e) =>
      (!tag || e.tags.includes(tag)) &&
      (!query.trim() || match(`${e.title} ${e.name} ${e.tags.join(' ')} ${e.text}`, query)),
  )
}

export function collectTags(entries: LibraryEntry[]): Array<[string, number]> {
  const counts = new Map<string, number>()
  for (const e of entries) for (const t of e.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
}
