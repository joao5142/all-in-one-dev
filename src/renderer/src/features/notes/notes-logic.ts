import { extOf, type LibraryEntry } from '@shared/library'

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

/** Notas visíveis numa pasta (inclui subpastas), filtradas por busca e tag. */
export function filterNotes(
  entries: LibraryEntry[],
  folder: string,
  query: string,
  tag: string | null,
  match: (text: string, query: string) => boolean,
): LibraryEntry[] {
  return entries.filter(
    (e) =>
      (folder === '' || e.path.startsWith(folder + '/')) &&
      (!tag || e.tags.includes(tag)) &&
      (!query.trim() || match(`${e.title} ${e.name} ${e.tags.join(' ')} ${e.text}`, query)),
  )
}

export function collectTags(entries: LibraryEntry[]): Array<[string, number]> {
  const counts = new Map<string, number>()
  for (const e of entries) for (const t of e.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
}
