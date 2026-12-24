import { useEffect, useRef, type MutableRefObject } from 'react'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, placeholder as placeholderExt } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { cn } from '@/lib/cn'
import { currentLine, onLine } from './current-line'
import { editorApi, type EditorApi } from './editor-api'
import { codeLanguages } from './languages'
import { livePreview, type LivePreviewOptions } from './live-preview'

interface LivePreviewEditorProps extends LivePreviewOptions {
  value: string
  onChange: (value: string) => void
  label: string
  className?: string
  autoFocus?: boolean
  placeholder?: string
  /** Em que linha o cursor está (0 = primeira). */
  onCursorLine?: (line: number) => void
  /** Recebe os comandos do editor (inserir texto, ir para uma linha) enquanto ele existir. */
  apiRef?: MutableRefObject<EditorApi | null>
}

/**
 * Editor com "Live Preview" (como o Obsidian): edita o Markdown do arquivo,
 * mas mostra o resultado formatado fora da linha do cursor.
 */
export function LivePreviewEditor({
  value,
  onChange,
  label,
  className,
  autoFocus,
  apiRef,
  placeholder,
  onCursorLine,
  resolveImage,
  openLink,
}: LivePreviewEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  // As funções mudam a cada render; o editor lê sempre a mais nova.
  const latest = useRef({ onChange, onCursorLine, resolveImage, openLink })
  /** Último texto que saiu daqui: não volta para dentro (o cabeçalho da nota pode mudar o que volta). */
  const emitted = useRef(value)
  latest.current = { onChange, onCursorLine, resolveImage, openLink }

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
          markdown({ base: markdownLanguage, codeLanguages }),
          livePreview({
            resolveImage: (t) => latest.current.resolveImage(t),
            openLink: (t, h, n) => latest.current.openLink(t, h, n),
          }),
          currentLine,
          onLine((line) => latest.current.onCursorLine?.(line)),
          placeholder ? placeholderExt(placeholder) : [],
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'true', lang: 'pt-BR' }),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return
            emitted.current = u.state.doc.toString()
            latest.current.onChange(emitted.current)
          }),
        ],
      }),
    })
    view.current = v
    if (apiRef) apiRef.current = editorApi(v)
    if (autoFocus) v.focus()
    return () => {
      if (apiRef) apiRef.current = null
      v.destroy()
      view.current = null
    }
    // Um editor por nota: quem usa troca a `key` ao abrir outra nota.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Texto mudou por fora (ex.: arquivo alterado no disco): substitui sem perder o editor.
  useEffect(() => {
    const v = view.current
    if (!v || value === emitted.current) return
    emitted.current = value
    if (v.state.doc.toString() !== value)
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  return <div ref={host} className={cn('live-preview min-h-0', className)} />
}
