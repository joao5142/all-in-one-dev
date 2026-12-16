/** Busca e listagem das notas da wiki (funções puras). */
import { baseName, type LibraryEntry, type LibraryNode } from '@shared/library'

export const isNote = (name: string): boolean => /\.md$/i.test(name)

export const titleOf = (path: string): string => baseName(path).replace(/\.md$/i, '')

export function flatten(node: LibraryNode | undefined, out: string[] = []): string[] {
  if (!node) return out
  for (const c of node.children ?? []) {
    if (c.kind === 'file') out.push(c.path)
    else flatten(c, out)
  }
  return out
}

export function search(entries: LibraryEntry[], query: string): LibraryEntry[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const score = (e: LibraryEntry): number =>
    titleOf(e.path).toLowerCase().includes(q) ? 2 : e.text.toLowerCase().includes(q) ? 1 : 0
  return entries
    .map((e) => ({ e, s: score(e) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || a.e.path.localeCompare(b.e.path))
    .slice(0, 80)
    .map((x) => x.e)
}

export function snippetOf(text: string, query: string): string {
  const i = text.toLowerCase().indexOf(query.trim().toLowerCase())
  if (i < 0) return text.slice(0, 120)
  const start = Math.max(0, i - 40)
  return (start > 0 ? '…' : '') + text.slice(start, i + 80).replace(/\s+/g, ' ')
}

export function startsWithTitle(source: string, title: string): boolean {
  const first =
    source
      .replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '')
      .trimStart()
      .split('\n')[0] ?? ''
  return /^#\s/.test(first) && first.replace(/^#\s+/, '').trim().toLowerCase() === title.toLowerCase()
}
