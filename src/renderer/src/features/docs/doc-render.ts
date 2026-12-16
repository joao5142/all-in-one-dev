import { renderMarkdown } from '@/lib/markdown'
import { prepareWikiMarkdown, resolveWikiTarget } from '@/lib/wiki-markdown'
import { api } from '@/lib/api'
import { renderMermaid } from '@/lib/mermaid'

const AREA = 'docs'

/** Id do título da seção `n` (na ordem do documento), para "ir à seção". */
export const sectionId = (n: number): string => `doc-section-${n}`

/** Imagens já lidas do disco (data URL), para não reler a cada tecla. */
const cache = new Map<string, Promise<string>>()
export function loadAsset(path: string): Promise<string> {
  let p = cache.get(path)
  if (!p) {
    p = api.library.asset(AREA, path)
    p.catch(() => cache.delete(path))
    cache.set(path, p)
  }
  return p
}

/** Acha o arquivo que o documento cita: relativo ao documento, à pasta, ou só pelo nome. */
export const resolveTarget = (target: string, from: string, files: string[]): string | null =>
  resolveWikiTarget(target, from, files)

/** Imagem para o editor: https direto; do Docs, lida do disco. */
export async function resolveImage(target: string, from: string, files: string[]): Promise<string | null> {
  if (/^(https?:|data:)/i.test(target)) return target
  const path = resolveTarget(target, from, files)
  if (!path) return null
  try {
    return await loadAsset(path)
  } catch {
    return null
  }
}

export interface RenderedDoc {
  html: string
  /** Código de cada bloco mermaid; o HTML tem `<div class="wiki-mermaid" data-index="n">`. */
  mermaid: string[]
}

/** Markdown do documento → HTML seguro (DOMPurify), com os blocos Mermaid marcados. */
export function renderDoc(body: string): RenderedDoc {
  const prepared = prepareWikiMarkdown(body)
  return { html: renderMarkdown(prepared.markdown), mermaid: prepared.mermaid }
}

const note = (doc: Document, text: string): HTMLElement => {
  const el = doc.createElement('div')
  el.className = 'doc-missing'
  el.textContent = text
  return el
}

/**
 * HTML completo para o PDF: imagens do Docs embutidas (a janela do PDF não lê
 * o disco nem a rede) e diagramas Mermaid desenhados no tema claro.
 */
export async function htmlForPdf(body: string, path: string, files: string[]): Promise<string> {
  const { html, mermaid } = renderDoc(body)
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html')
  const root = doc.getElementById('root')!

  await Promise.all(
    [...root.querySelectorAll('img')].map(async (img) => {
      const raw = img.dataset.wikiSrc ?? img.getAttribute('src') ?? ''
      if (/^data:/i.test(raw)) return
      const target = /^https?:/i.test(raw) ? null : resolveTarget(raw, path, files)
      const url = target ? await loadAsset(target).catch(() => null) : null
      if (url) img.setAttribute('src', url)
      else img.replaceWith(note(doc, `Imagem fora do PDF: ${raw}`))
    }),
  )

  for (const el of root.querySelectorAll<HTMLElement>('.wiki-mermaid')) {
    const r = await renderMermaid(mermaid[Number(el.dataset.index)] ?? '', { background: 'paper' })
    if (r.ok) {
      el.className = 'doc-diagram'
      el.innerHTML = r.svg
    } else el.replaceWith(note(doc, `Diagrama Mermaid com erro: ${r.error}`))
  }
  // Links internos não levam a lugar nenhum num PDF.
  root.querySelectorAll('a').forEach((a) => {
    if (!/^(https?:|mailto:)/i.test(a.getAttribute('href') ?? '')) a.removeAttribute('href')
  })
  return root.innerHTML
}
