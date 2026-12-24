import { Tag } from '@/components/ui/Tag'
import { guessTextLanguage } from '@/components/editor/languages'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { useEffect, useMemo, useState, useRef, type MouseEvent } from 'react'
import { X } from 'lucide-react'
import { linkTarget } from '@shared/docs'
import { baseName, extOf, joinRel, parentOf, stripExt } from '@shared/library'
import { normalizeTags, parseNote, serializeNote } from '@shared/frontmatter'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { decorateCodeBlocks } from '@/components/editor/code-blocks'
import type { EditorApi } from '@/components/editor/editor-api'
import { editorMenu, readerMenu } from '@/components/editor/text-menu'
import { IconButton } from '@/components/ui/Button'
import { openContextMenu } from '@/components/ui/context-menu'
import { api } from '@/lib/api'
import { toast } from '@/lib/toast'
import { normalizePath } from '@/lib/wiki-markdown'
import { readClipboard, saveImages, useImageDrop } from '@/platform/library/images'
import { langFromFilename } from '@/lib/langkit/langkit'
import { renderMermaid } from '@/lib/mermaid'
import { renderMarkdown, toggleTaskAt, wireTaskCheckboxes } from '@/lib/markdown'
import { noteKind } from '../notes-logic'
import { useNotes } from '../notes-store'

interface NoteEditorProps {
  path: string
  onRename: (newStem: string) => void
}

/** Editor da nota aberta: nome (= nome do arquivo), tags no front matter e corpo. */
export function NoteEditor({ path, onRename }: NoteEditorProps) {
  const content = useNotes((s) => s.content)
  const saved = useNotes((s) => s.saved)
  const preview = useNotes((s) => s.preview)
  const { setContent } = useNotes.getState()
  const kind = noteKind(path)
  const parsed = useMemo(() => (kind === 'markdown' ? parseNote(content) : null), [content, kind])
  const [title, setTitle] = useState(stripExt(baseName(path)))
  const [tagInput, setTagInput] = useState('')

  useEffect(() => setTitle(stripExt(baseName(path))), [path])

  const setTags = (tags: string[]) =>
    parsed && setContent(serializeNote({ ...parsed, tags: normalizeTags(tags) }))
  const setBody = (body: string) => setContent(parsed ? serializeNote({ ...parsed, body }) : body)
  const body = parsed ? parsed.body : content
  const showPreview = kind === 'markdown' && preview !== 'edit'
  const showEditor = kind !== 'markdown' || preview !== 'preview'
  const html = useMemo(() => (showPreview ? renderMarkdown(body) : ''), [showPreview, body])
  // Cores: Markdown nas notas .md, a linguagem do arquivo nas de código, e nas
  // de texto o que o conteúdo parece ser (comandos, SQL, JSON…).
  const textLanguage = useMemo(() => (kind === 'text' ? guessTextLanguage(body) : 'text'), [kind, body])
  const language =
    kind === 'markdown' ? 'markdown' : kind === 'code' ? (langFromFilename(path) ?? 'text') : textLanguage
  const words = body.trim() ? body.trim().split(/\s+/).length : 0
  const previewRef = useRef<HTMLElement>(null)
  // Tarefas "- [ ]" da prévia: clicar na linha marca no texto (e salva como qualquer edição).
  const bodyRef = useRef(body)
  bodyRef.current = body
  useEffect(() => {
    const root = previewRef.current
    if (!root) return
    return wireTaskCheckboxes(root, (i) => setBody(toggleTaskAt(bodyRef.current, i)))
    // setBody muda a cada render; lê o texto atual pelo ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html])
  // Código com linguagem e botão de copiar, e as imagens guardadas ao lado da nota.
  useEffect(() => {
    const root = previewRef.current
    if (!root) return
    let alive = true
    const undecorate = decorateCodeBlocks(root)
    root.querySelectorAll('img').forEach((img) => {
      const src = img.getAttribute('src') ?? ''
      if (!src || /^(data:|blob:)/i.test(src)) return
      img.removeAttribute('src')
      let target = src
      try {
        target = decodeURI(src)
      } catch {
        /* mantém como está */
      }
      void api.library.asset('notas', normalizePath(joinRel(parentOf(path), target))).then(
        (url) => alive && (img.src = url),
        () => alive && (img.alt = `Imagem não encontrada: ${target}`),
      )
    })
    return () => {
      alive = false
      undecorate()
    }
  }, [html, path])

  const editor = useRef<EditorApi | null>(null)
  const isActive = useNav((s) => s.tool === 'notes')
  const insert = (text: string) => {
    if (editor.current) return editor.current.insert(text)
    setBody(`${bodyRef.current.replace(/\s*$/, '')}\n\n${text.trim()}\n`)
    toast.success('Colado no fim da nota')
  }
  const attach = async (images: File[]) => {
    if (kind !== 'markdown') return toast.info('Só notas em Markdown (.md) mostram imagens.')
    const saved = await saveImages('notas', joinRel(parentOf(path), 'anexos'), images)
    if (saved.length)
      insert(
        saved.map((p) => `![${stripExt(baseName(p))}](${linkTarget(`anexos/${baseName(p)}`)})`).join('\n\n') +
          '\n',
      )
  }
  const dropZone = useImageDrop(isActive, (images) => void attach(images))
  const paste = async () => {
    const { text, images } = await readClipboard()
    if (images.length) await attach(images)
    else if (text) insert(text)
  }
  const onContextMenu = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement
    const root = previewRef.current
    if (root?.contains(target)) openContextMenu(e, readerMenu(target, root))
    else if (editor.current && kind === 'markdown')
      openContextMenu(e, editorMenu({ editor: editor.current, paste: () => void paste() }))
  }

  // Blocos ```mermaid da prévia viram diagramas (com o Mermaid de verdade).
  useEffect(() => {
    const root = previewRef.current
    if (!root) return
    let alive = true
    const timer = window.setTimeout(() => {
      root.querySelectorAll<HTMLElement>('pre > code.language-mermaid').forEach((code) => {
        const pre = code.parentElement!
        void renderMermaid(code.textContent ?? '').then((r) => {
          if (!alive || !r.ok || !pre.isConnected) return
          const box = document.createElement('div')
          box.className = 'mermaid-view my-3 overflow-x-auto rounded-lg border border-line bg-surface-1 p-4'
          box.innerHTML = r.svg
          pre.replaceWith(box)
        })
      })
    }, 300)
    return () => {
      alive = false
      window.clearTimeout(timer)
    }
  }, [html])

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-8 pb-2 pt-6">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => title.trim() && title.trim() !== stripExt(baseName(path)) && onRename(title.trim())}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label="Nome da nota"
          className="min-w-0 flex-[1_1_100%] bg-transparent text-[22px] font-semibold leading-tight outline-hidden"
        />
        {parsed && (
          <div className="flex flex-wrap items-center gap-1.5">
            {parsed.tags.map((t) => (
              <Tag key={t} name={t} className="gap-0.5 pr-0">
                #{t}
                <IconButton
                  label={`Remover tag ${t}`}
                  className="h-5 w-5 text-current hover:bg-transparent hover:text-current"
                  onClick={() => setTags(parsed.tags.filter((x) => x !== t))}
                >
                  <X size={11} />
                </IconButton>
              </Tag>
            ))}
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault()
                  if (tagInput.trim()) setTags([...parsed.tags, tagInput])
                  setTagInput('')
                }
              }}
              aria-label="Adicionar tag"
              placeholder="+ tag"
              className="h-6 w-20 bg-transparent text-xs outline-hidden placeholder:text-ink-faint"
            />
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1" onContextMenu={onContextMenu} {...dropZone}>
        {showEditor && showPreview ? (
          // Lado a lado: a borda entre o texto e a prévia pode ser arrastada.
          <ResizablePane
            id="notes.editor"
            side="left"
            label="editor"
            defaultSize={520}
            min={260}
            max={1200}
            className="flex border-r border-line"
          >
            <CodeEditor
              label="Conteúdo da nota"
              apiRef={editor}
              value={body}
              onChange={setBody}
              language={language}
              wrap
              placeholder="Escreva aqui…"
              className="min-w-0 flex-1"
            />
          </ResizablePane>
        ) : (
          showEditor && (
            <CodeEditor
              label="Conteúdo da nota"
              apiRef={editor}
              value={body}
              onChange={setBody}
              language={language}
              wrap={kind !== 'code'}
              placeholder="Escreva aqui…"
              className="min-w-0 flex-1"
            />
          )
        )}
        {showPreview && (
          // HTML já sanitizado pelo DOMPurify em renderMarkdown.
          <article
            ref={previewRef}
            className="markdown min-h-0 min-w-0 flex-1 overflow-y-auto px-6 py-5"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-4 border-t border-line px-6 py-1.5 text-xs text-ink-muted">
        <span>
          {kind === 'markdown' ? 'Markdown' : kind === 'code' ? extOf(path).toUpperCase() : 'Texto'}
        </span>
        <span>{words} palavras</span>
        <span>{content === saved ? 'Salvo automaticamente' : 'Salvando…'}</span>
        <span className="flex-1" />
        <span className="font-mono">Notas/{path}</span>
      </footer>
    </div>
  )
}
