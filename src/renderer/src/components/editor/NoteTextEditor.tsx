import { useEffect, useRef, type MutableRefObject } from 'react'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import { EditorView, highlightActiveLineGutter, keymap, lineNumbers, placeholder as placeholderExt } from '@codemirror/view' // prettier-ignore
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, foldGutter, foldKeymap, indentOnInput, syntaxHighlighting } from '@codemirror/language' // prettier-ignore
import { searchKeymap } from '@codemirror/search'
import { cn } from '@/lib/cn'
import { codeTheme } from './code-theme'
import { currentLine, onLine } from './current-line'
import { editorApi, type EditorApi } from './editor-api'
import { loadNoteLanguage, noteHighlight } from './languages'
import { codeColors, textColors } from './note-colors'

interface NoteTextEditorProps {
  value: string
  onChange: (value: string) => void
  /** "text" para texto comum; senão a linguagem ("sql", "shell", "markdown", "py"…). */
  type: string
  /** Texto comum sem nenhuma cor. */
  plain?: boolean
  label: string
  placeholder?: string
  className?: string
  apiRef?: MutableRefObject<EditorApi | null>
  /** Em que linha o cursor está (0 = primeira). */
  onCursorLine?: (line: number) => void
}

const selection = EditorView.theme({
  // A seleção do navegador, colada no texto, e não a linha inteira.
  '.cm-content ::selection': { backgroundColor: 'rgb(var(--accent) / 0.26)' },
})
const textTheme = EditorView.theme({
  '&': { fontSize: '15px' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.75' },
  '.cm-content': {
    maxWidth: '780px',
    margin: '0 auto',
    padding: '4px 32px 40vh',
    caretColor: 'rgb(var(--hue))',
  },
  '.cm-line': { padding: '0' },
})
const noteCodeTheme = EditorView.theme({
  '.cm-content': { padding: '4px 0 40vh' },
  '.cm-line': { padding: '0 24px 0 12px' },
  '.cm-gutters': { borderRight: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '46px', padding: '0 9px 0 8px' },
  '.cm-lineNumbers .cm-activeLineGutter': { color: 'rgb(var(--ink))', fontWeight: '600' },
})

const look = (type: string, plain: boolean): Extension =>
  type === 'text'
    ? [EditorView.lineWrapping, currentLine, textTheme, plain ? [] : textColors]
    : [
        lineNumbers(),
        foldGutter({ openText: '▾', closedText: '▸' }),
        highlightActiveLineGutter(),
        indentOnInput(),
        bracketMatching(),
        noteCodeTheme,
        type === 'markdown' || type === 'shell' ? EditorView.lineWrapping : [],
        type === 'markdown' ? [] : codeColors,
      ]

/**
 * O texto de uma nota que não é mostrada formatada: texto comum em letra de leitura, ou código
 * com as cores da linguagem. Trocar de tipo não recria o editor: o Desfazer continua valendo.
 */
export function NoteTextEditor({
  value,
  onChange,
  type,
  plain = false,
  label,
  placeholder,
  className,
  apiRef,
  onCursorLine,
}: NoteTextEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const parts = useRef({ look: new Compartment(), lang: new Compartment() })
  const latest = useRef({ onChange, onCursorLine })
  latest.current = { onChange, onCursorLine }
  /** Último texto que saiu daqui: não volta para dentro. */
  const emitted = useRef(value)

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          EditorState.tabSize.of(2),
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap, ...foldKeymap]),
          syntaxHighlighting(noteHighlight),
          // Os ajustes de cada tipo vêm antes para valer sobre o tema comum.
          parts.current.look.of(look(type, plain)),
          selection,
          codeTheme,
          parts.current.lang.of([]),
          placeholder ? placeholderExt(placeholder) : [],
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
          onLine((line) => latest.current.onCursorLine?.(line)),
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
    return () => {
      if (apiRef) apiRef.current = null
      v.destroy()
      view.current = null
    }
    // Criado uma vez por nota aberta; o resto entra pelos efeitos abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const v = view.current
    if (!v || value === emitted.current) return
    emitted.current = value
    v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    view.current?.dispatch({ effects: parts.current.look.reconfigure(look(type, plain)) })
    let alive = true
    void loadNoteLanguage(type).then((lang) => {
      if (alive) view.current?.dispatch({ effects: parts.current.lang.reconfigure(lang) })
    })
    return () => {
      alive = false
    }
  }, [type, plain])

  return <div ref={host} className={cn('note-text min-h-0 overflow-hidden', className)} />
}
