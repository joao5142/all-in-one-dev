import { useEffect, useMemo, useRef, type MouseEvent } from 'react'
import { decorateCodeBlocks } from '@/components/editor/code-blocks'
import { renderMarkdown, toggleTaskAt, wireTaskCheckboxes } from '@/lib/markdown'
import { renderMermaid } from '@/lib/mermaid'
import { prepareWikiMarkdown, resolveWikiTarget } from '@/lib/wiki-markdown'
import { useWiki } from '../wiki-store'
import { startsWithTitle, titleOf } from '../wiki-search'
import { loadAsset, followLink } from '../wiki-links'
import { Crumbs } from './Chrome'

export function NoteReader({ path, source, files }: { path: string; source: string; files: string[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const prepared = useMemo(() => prepareWikiMarkdown(source), [source])
  const html = useMemo(() => renderMarkdown(prepared.markdown), [prepared])
  const pendingHeading = useWiki((s) => s.pendingHeading)

  // Depois de desenhar o HTML: imagens do cofre, diagramas Mermaid, ids dos títulos e links quebrados.
  useEffect(() => {
    const root = ref.current
    if (!root) return
    let alive = true
    root.querySelectorAll('h1, h2, h3, h4').forEach((h, i) => (h.id = `wiki-h-${i}`))
    // Tarefas "- [ ]": clicar na linha marca no arquivo (o salvamento automático grava).
    const unwire = wireTaskCheckboxes(root, (i) => {
      const wiki = useWiki.getState()
      wiki.setContent(toggleTaskAt(wiki.content, i))
    })

    const undecorate = decorateCodeBlocks(root)

    root.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      const raw = img.dataset.wikiSrc ?? img.getAttribute('src') ?? ''
      if (!raw || /^(https?:|data:|blob:)/i.test(raw)) return
      const target = resolveWikiTarget(raw, path, files)
      img.removeAttribute('src')
      if (!target) {
        img.replaceWith(missing(`Imagem não encontrada: ${raw}`))
        return
      }
      img.loading = 'lazy'
      img.title = target
      void loadAsset(target).then(
        (url) => alive && (img.src = url),
        () => alive && img.replaceWith(missing(`Não consegui abrir a imagem: ${raw}`)),
      )
    })

    root.querySelectorAll<HTMLAnchorElement>('a').forEach((a) => {
      const href = a.getAttribute('href') ?? ''
      const target = a.dataset.wikiLink ?? (/^(https?:|mailto:|#)/i.test(href) ? null : href)
      if (target === null || target === undefined) return
      if (target && !resolveWikiTarget(target, path, files)) {
        a.classList.add('wiki-link-missing')
        a.title = 'Nota ainda não existe (clique para criar)'
      }
    })

    root.querySelectorAll<HTMLElement>('.wiki-mermaid').forEach((el) => {
      const code = prepared.mermaid[Number(el.dataset.index)] ?? ''
      void renderMermaid(code).then((r) => {
        if (!alive) return
        if (r.ok) el.innerHTML = r.svg
        else el.replaceChildren(missing(`Diagrama Mermaid com erro: ${r.error}`))
      })
    })
    return () => {
      alive = false
      unwire()
      undecorate()
    }
  }, [html, path, files, prepared])

  // Link com #Título: rola até o título depois de abrir.
  useEffect(() => {
    if (!pendingHeading || !ref.current) return
    const want = pendingHeading.toLowerCase()
    const h = [...ref.current.querySelectorAll('h1, h2, h3, h4, h5, h6')].find((x) =>
      x.textContent?.trim().toLowerCase().includes(want),
    )
    h?.scrollIntoView({ block: 'start' })
    useWiki.getState().consumeHeading()
  }, [html, pendingHeading])

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    const href = a.getAttribute('href') ?? ''
    if (/^(https?:|mailto:)/i.test(href)) return // abre fora do app
    e.preventDefault()
    const target = a.dataset.wikiLink ?? (href.startsWith('#') ? '' : href)
    const heading =
      a.dataset.wikiHeading ?? (href.startsWith('#') ? decodeURIComponent(href.slice(1)) : undefined)
    void followLink(target, heading, path, files, e.ctrlKey || e.metaKey || e.button === 1)
  }

  return (
    <article className="mx-auto max-w-[780px] px-8 py-6">
      <Crumbs path={path} />
      {/* Como o "título em linha" do Obsidian; some se a nota já começa com o mesmo título. */}
      {!startsWithTitle(source, titleOf(path)) && (
        <h1 className="pb-1 pt-2 text-[28px] font-bold leading-tight">{titleOf(path)}</h1>
      )}
      <div
        ref={ref}
        onClick={onClick}
        className="markdown wiki-md text-[15px] leading-relaxed"
        // HTML sanitizado pelo DOMPurify em renderMarkdown.
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </article>
  )
}

function missing(text: string): HTMLElement {
  const el = document.createElement('div')
  el.className = 'wiki-missing'
  el.textContent = text
  return el
}
