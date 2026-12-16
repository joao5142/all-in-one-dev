import type { LibraryArea, LibraryEntry } from '@shared/library'

export interface ContentHit {
  area: LibraryArea
  path: string
  title: string
  /** Trecho em volta do que casou: "…a consulta de pedidos por status…". */
  snippet: string
}

/** Minúsculas e sem acento: "Ação" casa com "acao". */
export const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * Busca o texto dentro dos arquivos já lidos (notas, wiki, docs, consultas
 * salvas, requisições). Todas as palavras precisam aparecer; o trecho mostra
 * a primeira. Títulos que casam vêm primeiro.
 */
export function searchContent(
  sources: Array<{ area: LibraryArea; entries: LibraryEntry[] }>,
  query: string,
  max = 12,
): ContentHit[] {
  const words = fold(query)
    .split(/\s+/)
    .filter((w) => w.length >= 2)
  if (words.length === 0 || fold(query).trim().length < 3) return []
  const hits: Array<ContentHit & { score: number }> = []
  for (const { area, entries } of sources) {
    for (const e of entries) {
      const title = e.title || e.name
      const hay = fold(`${title}\n${e.tags.join(' ')}\n${e.text || e.excerpt}`)
      if (!words.every((w) => hay.includes(w))) continue
      const body = e.text || e.excerpt
      const at = fold(body).indexOf(words[0])
      const start = Math.max(0, at - 40)
      const raw = at >= 0 ? body.slice(start, at + words[0].length + 60) : e.excerpt
      const snippet = `${start > 0 ? '…' : ''}${raw.replace(/\s+/g, ' ').trim()}${at >= 0 && at + 60 < body.length ? '…' : ''}`
      const score = words.filter((w) => fold(title).includes(w)).length * 10 + (at >= 0 ? 1 : 0)
      hits.push({ area, path: e.path, title, snippet, score })
    }
  }
  return hits
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, max)
    .map(({ score: _score, ...h }) => h)
}
