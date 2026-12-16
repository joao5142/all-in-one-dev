/**
 * Front matter mínimo para notas Markdown:
 *
 *   ---
 *   tags: [api, ideia]
 *   ---
 *   # Título
 *
 * Só lemos/escrevemos `tags`; o resto do bloco é preservado como está.
 */

export interface ParsedNote {
  tags: string[]
  body: string
  /** Linhas do front matter que não são `tags` (preservadas ao salvar). */
  extra: string[]
}

const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export function parseNote(text: string): ParsedNote {
  const m = FM.exec(text)
  if (!m) return { tags: [], body: text, extra: [] }
  const lines = m[1].split(/\r?\n/)
  let tags: string[] = []
  const extra: string[] = []
  for (const line of lines) {
    const t = /^tags\s*:\s*(.*)$/.exec(line)
    if (t) tags = parseTagList(t[1])
    else extra.push(line)
  }
  return { tags, body: text.slice(m[0].length), extra }
}

function parseTagList(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, '').replace(/\]$/, '')
  return normalizeTags(inner.split(','))
}

export function normalizeTags(tags: string[]): string[] {
  const out: string[] = []
  for (const tag of tags) {
    const clean = tag
      .trim()
      .replace(/^["'#]+|["']+$/g, '')
      .trim()
    if (clean && !out.includes(clean)) out.push(clean)
  }
  return out
}

export function serializeNote(note: ParsedNote): string {
  const fm = [...note.extra.filter((l) => l.trim() !== '')]
  if (note.tags.length) fm.unshift(`tags: [${note.tags.join(', ')}]`)
  if (fm.length === 0) return note.body
  return `---\n${fm.join('\n')}\n---\n${note.body}`
}

export function excerptOf(body: string, max = 140): string {
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
  return lines
    .join(' ')
    .replace(/[#*`>_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}
