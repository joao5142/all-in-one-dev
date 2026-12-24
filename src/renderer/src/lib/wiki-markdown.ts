import { IMAGE_EXTENSIONS } from '@shared/library'

/**
 * Markdown do Obsidian → Markdown que o `marked` entende, mais marcações
 * (atributos data-*) que a tela da Wiki completa depois:
 *  - `![[imagem.png|300]]` → <img data-wiki-src="imagem.png" width="300">
 *  - `![[Outra nota]]`     → link para a nota (a nota não é embutida)
 *  - `[[Nota#Título|texto]]` → <a data-wiki-link="Nota" data-wiki-heading="Título">texto</a>
 *  - blocos ```mermaid     → <div class="wiki-mermaid" data-index="n">, desenhados depois
 *  - `==marcado==`         → <mark>
 *  - `> [!info] Título`    → citação com o título marcado (`data-callout`), que o CSS pinta pelo tipo
 * Nada disso é aplicado dentro de blocos de código ou de `código em linha`.
 */
export interface WikiSource {
  markdown: string
  /** Código de cada bloco mermaid, na ordem (o índice vai em `data-index`). */
  mermaid: string[]
}

const IMAGE_RE = new RegExp(`\\.(${IMAGE_EXTENSIONS.join('|')})$`, 'i')
export const isImagePath = (p: string): boolean => IMAGE_RE.test(p)

const escapeAttr = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export function prepareWikiMarkdown(source: string): WikiSource {
  const mermaid: string[] = []
  const body = stripFrontMatter(source)
  // Separa blocos de código cercados; só o texto fora deles é transformado.
  const parts = body.split(/^(```|~~~)([^\n]*)\n([\s\S]*?)^\1[ \t]*$/m)
  let out = ''
  for (let i = 0; i < parts.length; i += 4) {
    out += transformText(parts[i] ?? '')
    if (i + 3 < parts.length) {
      const fence = parts[i + 1]
      const info = (parts[i + 2] ?? '').trim()
      const code = parts[i + 3] ?? ''
      if (/^mermaid\b/i.test(info)) {
        out += `<div class="wiki-mermaid" data-index="${mermaid.length}"></div>\n`
        mermaid.push(code)
      } else out += `${fence}${parts[i + 2]}\n${code}${fence}`
    }
  }
  return { markdown: out, mermaid }
}

function stripFrontMatter(text: string): string {
  const m = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(text)
  return m ? text.slice(m[0].length) : text
}

/** Aplica as conversões fora de `código em linha`. */
function transformText(text: string): string {
  return text
    .split(/(`[^`\n]+`)/)
    .map((chunk, i) => (i % 2 === 1 ? chunk : transformChunk(chunk)))
    .join('')
}

function transformChunk(text: string): string {
  return text
    .replace(
      /^(>\s*)\[!(\w+)\][-+]?[ \t]*(.*)$/gm,
      (_m, lead: string, kind: string, title: string) =>
        `${lead}<strong class="callout-title" data-callout="${calloutTone(kind)}">${escapeText(title.trim() || kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase())}</strong>`,
    )
    .replace(/!\[\[([^\]\n]+)\]\]/g, (_m, inner: string) => {
      const [target, size] = splitPipe(inner)
      if (isImagePath(target)) {
        const width = /^\d+(x\d+)?$/.test(size ?? '') ? ` width="${size!.split('x')[0]}"` : ''
        return `<img data-wiki-src="${escapeAttr(target)}" alt="${escapeAttr(baseOf(target))}"${width}>`
      }
      return linkHtml(target, size)
    })
    .replace(/\[\[([^\]\n]+)\]\]/g, (_m, inner: string) => {
      const [target, alias] = splitPipe(inner)
      return linkHtml(target, alias)
    })
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
}

/** A cor de um destaque do Obsidian, pelo tipo escrito em `[!tipo]`. */
export function calloutTone(kind: string): 'info' | 'tip' | 'warn' | 'danger' | 'note' {
  const k = kind.toLowerCase()
  if (/^(tip|hint|important|success|check|done)$/.test(k)) return 'tip'
  if (/^(warning|caution|attention|question|help|faq)$/.test(k)) return 'warn'
  if (/^(danger|error|bug|failure|fail|missing)$/.test(k)) return 'danger'
  if (/^(quote|cite|example)$/.test(k)) return 'note'
  return 'info'
}

function splitPipe(inner: string): [string, string | undefined] {
  const i = inner.indexOf('|')
  return i < 0 ? [inner.trim(), undefined] : [inner.slice(0, i).trim(), inner.slice(i + 1).trim()]
}

function linkHtml(target: string, alias?: string): string {
  const hash = target.indexOf('#')
  const note = hash < 0 ? target : target.slice(0, hash)
  const heading = hash < 0 ? '' : target.slice(hash + 1)
  const label = alias || (note ? baseOf(note) : heading) + (note && heading ? ` › ${heading}` : '')
  return (
    `<a href="#" class="wiki-link" data-wiki-link="${escapeAttr(note)}"` +
    (heading ? ` data-wiki-heading="${escapeAttr(heading)}"` : '') +
    `>${escapeText(label)}</a>`
  )
}

const baseOf = (p: string): string => p.split('/').pop()!.replace(/\.md$/i, '')

/** Normaliza um caminho relativo ("a/./b/../c" → "a/c"). */
export function normalizePath(p: string): string {
  const out: string[] = []
  for (const part of p.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

/**
 * Acha o arquivo que um link do Obsidian aponta, como o Obsidian faz:
 * caminho relativo à nota, caminho a partir do cofre, ou só o nome do arquivo
 * em qualquer pasta (preferindo o mesmo cofre e a pasta mais próxima).
 * `files` são todos os caminhos da Wiki ("cofre/pasta/arquivo.ext").
 */
export function resolveWikiTarget(target: string, fromPath: string, files: string[]): string | null {
  let clean = target.trim()
  try {
    clean = decodeURI(clean)
  } catch {
    /* mantém como está */
  }
  if (!clean) return null
  const wantsNote = !isImagePath(clean) && !/\.[a-z0-9]{2,5}$/i.test(clean)
  const candidates = (name: string) => (wantsNote ? [`${name}.md`, name] : [name])
  const lower = new Map(files.map((f) => [f.toLowerCase(), f]))
  const fromDir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/')) : ''
  const vault = fromPath.split('/')[0]

  for (const c of candidates(clean)) {
    // 1. Relativo à pasta da nota.
    const rel = lower.get(normalizePath(`${fromDir}/${c}`).toLowerCase())
    if (rel) return rel
    // 2. A partir da raiz do cofre, ou da Wiki.
    const inVault = lower.get(normalizePath(`${vault}/${c}`).toLowerCase())
    if (inVault) return inVault
    const inWiki = lower.get(normalizePath(c).toLowerCase())
    if (inWiki) return inWiki
  }
  // 3. Só pelo final do caminho, em qualquer lugar.
  const tails = candidates(normalizePath(clean).toLowerCase()).map((c) => '/' + c)
  const matches = files.filter((f) => tails.some((t) => ('/' + f.toLowerCase()).endsWith(t)))
  if (matches.length === 0) return null
  const score = (f: string): number => {
    if (f.split('/')[0] !== vault) return -1000
    const a = f.split('/')
    const b = fromPath.split('/')
    let common = 0
    while (common < a.length && common < b.length && a[common] === b[common]) common++
    return common * 10 - a.length
  }
  return matches.sort((x, y) => score(y) - score(x))[0]
}

/** Títulos da nota (níveis 1 a 4), para o índice "Nesta nota". */
export function outlineOf(source: string): Array<{ level: number; text: string }> {
  const body = stripFrontMatter(source).replace(/^(```|~~~)[\s\S]*?^\1[ \t]*$/gm, '')
  const out: Array<{ level: number; text: string }> = []
  for (const m of body.matchAll(/^(#{1,4})[ \t]+(.+?)[ \t#]*$/gm)) {
    out.push({ level: m[1].length, text: m[2].replace(/[*_`]|\[\[|\]\]/g, '').trim() })
  }
  return out
}

/** Trecho de `text` que cita a nota `name` (para "Citada em"), ou null. */
export function backlinkSnippet(text: string, name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`\\[\\[(?:[^\\]|#]*/)?${escaped}(?:\\.md)?(?:[#|][^\\]]*)?\\]\\]`, 'i')
  const m = re.exec(text)
  if (!m) return null
  const start = Math.max(0, m.index - 50)
  const end = Math.min(text.length, m.index + m[0].length + 50)
  return (
    (start > 0 ? '…' : '') +
    text.slice(start, end).replace(/\s+/g, ' ').trim() +
    (end < text.length ? '…' : '')
  )
}
