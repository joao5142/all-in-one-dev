import { Tag } from '@/components/ui/Tag'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { useEffect, useMemo, useState, useRef, type MouseEvent } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import { linkTarget } from '@shared/docs'
import { baseName, extOf, joinRel, parentOf, stripExt } from '@shared/library'
import { normalizeTags, parseNote, serializeNote } from '@shared/frontmatter'
import { useNav } from '@/app/nav-store'
import { decorateCodeBlocks } from '@/components/editor/code-blocks'
import type { EditorApi } from '@/components/editor/editor-api'
import { LivePreviewEditor } from '@/components/editor/LivePreviewEditor'
import { NoteTextEditor } from '@/components/editor/NoteTextEditor'
import { editorMenu, readerMenu } from '@/components/editor/text-menu'
import { IconButton } from '@/components/ui/Button'
import { openContextMenu } from '@/components/ui/context-menu'
import { api } from '@/lib/api'
import { toast } from '@/lib/toast'
import { normalizePath } from '@/lib/wiki-markdown'
import { readClipboard, saveImages, useImageDrop } from '@/platform/library/images'
import { cn } from '@/lib/cn'
import { codeSections, markdownSections, textSections } from '@/lib/note-text'
import { renderMermaid } from '@/lib/mermaid'
import { renderMarkdown, toggleTaskAt, wireTaskCheckboxes } from '@/lib/markdown'
import { findNode, useLibrary } from '@/platform/library/library-store'
import { NOTE_TYPES, guessNoteType, noteKind } from '../notes-logic'
import { useNotes } from '../notes-store'
import { NoteIndex } from './NoteIndex'

const decode = (path: string): string => {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

interface NoteEditorProps {
  path: string
  onRename: (newStem: string) => void
}

/** Editor da nota aberta: nome (= nome do arquivo), tags no front matter e corpo. */
export function NoteEditor({ path, onRename }: NoteEditorProps) {
  const content = useNotes((s) => s.content)
  const saved = useNotes((s) => s.saved)
  const openId = useNotes((s) => s.openId)
  const view = useNotes((s) => s.view)
  const color = useNotes((s) => s.color)
  const chosen = useNotes((s) => s.types[path])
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
  const live = kind === 'markdown' && view === 'live'
  const showPreview = kind === 'markdown' && view === 'split'
  const html = useMemo(() => (showPreview ? renderMarkdown(body) : ''), [showPreview, body])
  // O tipo de uma nota .txt vem do conteúdo, ao abrir e quando muita coisa muda de uma vez (colar):
  // a tela não troca de cara no meio de uma frase.
  const guess = useRef({ id: -1, length: 0, type: 'text' })
  if (guess.current.id !== openId || Math.abs(body.length - guess.current.length) > 40)
    guess.current.type = kind === 'text' ? guessNoteType(body) : 'text'
  guess.current = { id: openId, length: body.length, type: guess.current.type }
  const type =
    kind === 'markdown'
      ? 'markdown'
      : kind === 'code'
        ? extOf(path).toLowerCase()
        : (chosen ?? guess.current.type)
  const prose = type === 'text'
  const [line, setLine] = useState(0)
  useEffect(() => setLine(0), [openId])
  const sections = useMemo(
    () => (type === 'markdown' ? markdownSections(body) : prose ? textSections(body) : codeSections(body)),
    [type, prose, body],
  )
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

  /** Imagem da nota: só as da própria biblioteca. */
  const resolveImage = async (target: string): Promise<string | null> => {
    if (/^data:/i.test(target)) return target
    if (/^\w+:/.test(target)) return null
    const rel = joinRel(parentOf(path), decode(target))
    return api.library.asset('notas', normalizePath(rel)).catch(() => null)
  }
  /** Ctrl+clique num link para outra nota: pelo caminho, ou pelo nome. */
  const openLink = (target: string) => {
    if (!target) return
    const rel = normalizePath(joinRel(parentOf(path), decode(target)))
    const name = decode(target).split('/').pop()!.toLowerCase()
    const found = findNode(useLibrary.getState().trees.notas, rel)
      ? rel
      : useNotes
          .getState()
          .entries.find((e) => [e.name, stripExt(e.name)].some((n) => n.toLowerCase() === name))?.path
    if (found) void useNotes.getState().open(found)
    else toast.info(`Não achei "${decode(target)}" nas Notas`)
  }

  const typeName =
    kind === 'markdown'
      ? 'Markdown'
      : kind === 'code'
        ? extOf(path).toUpperCase()
        : (NOTE_TYPES.find(([id]) => id === type)?.[1] ?? 'Texto')
  const chooseType = (e: MouseEvent) => {
    const { setType } = useNotes.getState()
    const item = (label: string, value: string | null) => ({
      label,
      icon: (chosen ?? null) === value ? <Check size={14} /> : <span className="w-3.5" />,
      onSelect: () => setType(path, value),
    })
    openContextMenu(e, [
      item('Automático', null),
      'separator',
      ...NOTE_TYPES.map(([id, label]) => item(label, id)),
    ])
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

  const textEditor = (
    <NoteTextEditor
      key={openId}
      label="Conteúdo da nota"
      apiRef={editor}
      value={body}
      onChange={setBody}
      type={type}
      plain={!color}
      onCursorLine={setLine}
      placeholder="Escreva aqui…"
      className="min-w-0 flex-1"
    />
  )

  return (
    <div className="flex min-w-0 flex-1">
      <div className="flex min-w-0 flex-1 flex-col">
        <div
          className={cn(
            'flex w-full flex-wrap items-center gap-x-3 gap-y-2 pb-3 pt-6',
            live || prose ? 'mx-auto max-w-[780px] px-8' : 'pl-[76px] pr-6',
          )}
        >
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title.trim() !== stripExt(baseName(path)) && onRename(title.trim())}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            aria-label="Nome da nota"
            className={cn(
              'min-w-0 flex-1 bg-transparent font-semibold leading-tight outline-hidden',
              live || prose ? 'text-[28px]' : 'text-[22px]',
            )}
          />
          {kind === 'markdown' && view !== 'split' && (
            <Switch
              label="Modo"
              value={view}
              options={[
                ['live', 'Formatado'],
                ['source', 'Markdown'],
              ]}
              onChange={(v) => useNotes.getState().setView(v)}
            />
          )}
          {prose && (
            <Switch
              label="Cores"
              value={color ? 'on' : 'off'}
              options={[
                ['on', 'Com cor'],
                ['off', 'Sem cor'],
              ]}
              onChange={(v) => useNotes.getState().setColor(v === 'on')}
            />
          )}
          {parsed && (
            <div className="flex w-full flex-wrap items-center gap-1.5">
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
          {live ? (
            <LivePreviewEditor
              key={openId}
              label="Conteúdo da nota"
              apiRef={editor}
              value={body}
              onChange={setBody}
              onCursorLine={setLine}
              resolveImage={resolveImage}
              openLink={openLink}
              placeholder="Escreva aqui…"
              className="note-live min-w-0 flex-1"
            />
          ) : showPreview ? (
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
              {textEditor}
            </ResizablePane>
          ) : (
            textEditor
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

        <footer className="flex items-center gap-4 border-t border-line px-6 py-1.5 text-xs text-ink-muted">
          {kind === 'text' ? (
            <button
              type="button"
              aria-haspopup="menu"
              aria-label={`Tipo da nota: ${typeName}`}
              title="Mudar o tipo"
              onClick={chooseType}
              className="-mx-2 flex h-6 items-center gap-1 rounded-md px-2 font-medium hover:bg-surface-2 hover:text-ink"
            >
              {typeName}
              <ChevronDown size={12} />
            </button>
          ) : (
            <span>{typeName}</span>
          )}
          <span className="whitespace-nowrap">
            {type === 'markdown' || prose ? `${words} palavras` : `${body.split('\n').length} linhas`}
          </span>
          <span className="whitespace-nowrap">Linha {line + 1}</span>
          <span className="whitespace-nowrap">
            {content === saved ? 'Salvo automaticamente' : 'Salvando…'}
          </span>
          <span className="min-w-0 flex-1 truncate text-right font-mono" title={`Notas/${path}`}>
            Notas/{path}
          </span>
        </footer>
      </div>
      {view !== 'split' || kind !== 'markdown' ? (
        <NoteIndex sections={sections} line={line} onGo={(l) => editor.current?.revealLine(l)} />
      ) : null}
    </div>
  )
}

/** Duas opções lado a lado. */
function Switch<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Array<[T, string]>
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-none gap-0.5 rounded-lg bg-surface-2 p-0.5">
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'h-7 rounded-md px-3 text-xs font-medium',
            value === id ? 'bg-surface-1 text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
