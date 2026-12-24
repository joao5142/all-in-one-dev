import { extOf, stripExt, type LibraryEntry } from '@shared/library'
import { guessTextLanguage } from '@/components/editor/languages'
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

/** O que uma nota .txt pode ser, na ordem do menu. */
export const NOTE_TYPES: Array<[string, string]> = [
  ['text', 'Texto'],
  ['sql', 'SQL'],
  ['shell', 'Comandos'],
  ['json', 'JSON'],
  ['javascript', 'JavaScript'],
  ['typescript', 'TypeScript'],
  ['python', 'Python'],
  ['yaml', 'YAML'],
  ['xml', 'XML'],
  ['html', 'HTML'],
  ['css', 'CSS'],
]

const SQL_LINE =
  /^\s*(?:select|from|where|(?:inner|left|right)\s+join|join|and|or|on|order\s+by|group\s+by|having|limit|union|insert|values|update|set|delete|create|alter|drop|begin|commit|--)(?![\p{L}\d_])/iu
const CODE_LINE = /[;{}([,]\s*$|^\s*(?:\/\/|\/\*|\*|[}\])])|=>/

/**
 * Tipo de uma nota .txt pelo conteúdo. Na dúvida é texto: anotação com um comando ou um
 * "nome: valor" no meio continua com cara de anotação.
 */
export function guessNoteType(text: string): string {
  const lines = text.split('\n').filter((l) => l.trim())
  if (!lines.length) return 'text'
  const share = (test: (l: string) => boolean) => lines.filter(test).length / lines.length
  if (lines.length >= 3 && share((l) => SQL_LINE.test(l)) >= 0.35) return 'sql'
  const guess = guessTextLanguage(text)
  switch (guess) {
    case 'json':
      return /"[^"\n]*"\s*:/.test(text) || /^\s*\[\s*["{[\d]/.test(text) ? guess : 'text'
    case 'javascript':
    case 'typescript':
    case 'css':
      return share((l) => CODE_LINE.test(l)) >= 0.3 ? guess : 'text'
    case 'yaml':
      // "Contato: Ana" também tem dois-pontos; YAML de verdade tem chaves simples e níveis.
      return /^\s*[\w.-]+:\s*$/m.test(text) &&
        /^ {2,}(?:- |[\w.-]+:)/m.test(text) &&
        share((l) => /^\s*(?:#|- |[\w.-]+:(?:\s|$)|---)/.test(l)) >= 0.85
        ? guess
        : 'text'
    case 'shell':
      return guessTextLanguage(text, lines.length * 0.6) === 'shell' ? guess : 'text'
    case 'markdown':
      return 'text'
    default:
      return guess
  }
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
