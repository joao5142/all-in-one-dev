import { useEffect, useMemo, useRef, type MouseEvent } from 'react'
import { decorateCodeBlocks } from '@/components/editor/code-blocks'
import { toggleTaskAt, wireTaskCheckboxes } from '@/lib/markdown'
import { cn } from '@/lib/cn'
import { renderMermaid } from '@/lib/mermaid'
import { loadAsset, renderDoc, resolveTarget, sectionId } from './doc-render'
import { useDocs } from './docs-store'

interface DocReaderProps {
  path: string
  body: string
  /** Todos os arquivos do Docs, para achar imagens e outros documentos. */
  files: string[]
  onOpenDoc: (path: string) => void
  className?: string
}

const missing = (text: string): HTMLElement => {
  const el = document.createElement('div')
  el.className = 'wiki-missing'
  el.textContent = text
  return el
}

/** Documento formatado: imagens do Docs, diagramas Mermaid e links entre documentos. */
export function DocReader({ path, body, files, onOpenDoc, className }: DocReaderProps) {
  const ref = useRef<HTMLDivElement>(null)
  const rendered = useMemo(() => renderDoc(body), [body])

  useEffect(() => {
    const root = ref.current
    if (!root) return
    let alive = true
    root.querySelectorAll('h2').forEach((h, i) => (h.id = sectionId(i)))
    // Tarefas "- [ ]": clicar na linha marca no documento (o salvamento automático grava).
    const unwire = wireTaskCheckboxes(root, (i) => {
      const docs = useDocs.getState()
      docs.setBody(toggleTaskAt(docs.body, i))
    })

    const undecorate = decorateCodeBlocks(root)

    root.querySelectorAll<HTMLImageElement>('img').forEach((img) => {
      const raw = img.dataset.wikiSrc ?? img.getAttribute('src') ?? ''
      if (!raw || /^(https?:|data:|blob:)/i.test(raw)) return
      const target = resolveTarget(raw, path, files)
      img.removeAttribute('src')
      if (!target) return img.replaceWith(missing(`Imagem não encontrada: ${raw}`))
      img.loading = 'lazy'
      void loadAsset(target).then(
        (url) => alive && (img.src = url),
        () => alive && img.replaceWith(missing(`Não consegui abrir a imagem: ${raw}`)),
      )
    })

    root.querySelectorAll<HTMLElement>('.wiki-mermaid').forEach((el) => {
      void renderMermaid(rendered.mermaid[Number(el.dataset.index)] ?? '').then((r) => {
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
  }, [rendered, path, files])

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    const href = a.getAttribute('href') ?? ''
    if (/^(https?:|mailto:)/i.test(href)) return // abre fora do app
    e.preventDefault()
    const target = a.dataset.wikiLink ?? href
    if (!target || target.startsWith('#')) return
    const resolved = resolveTarget(target.split('#')[0], path, files)
    if (resolved && /\.md$/i.test(resolved)) onOpenDoc(resolved)
  }

  return (
    <div
      ref={ref}
      onClick={onClick}
      className={cn('markdown wiki-md doc-read text-[15px] leading-relaxed', className)}
      // HTML sanitizado pelo DOMPurify em renderMarkdown.
      dangerouslySetInnerHTML={{ __html: rendered.html }}
    />
  )
}
