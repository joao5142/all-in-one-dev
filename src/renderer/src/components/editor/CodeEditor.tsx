import { useEffect, useRef, type KeyboardEvent, type MutableRefObject } from 'react'
import { Compartment, EditorState, type Extension } from '@codemirror/state'
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder as placeholderExt,
} from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language'
import { highlightSelectionMatches, searchKeymap } from '@codemirror/search'
import { cn } from '@/lib/cn'
import { editorApi, type EditorApi } from './editor-api'
import { codeHighlight, languageExtension, sqlExtension } from './languages'

interface CodeEditorProps {
  value: string
  onChange: (value: string) => void
  /** Id da linguagem ("json", "sql", "markdown", "shell", "mermaid", "text"…). */
  language: string
  label: string
  placeholder?: string
  /** Sem cores (texto puro). */
  plain?: boolean
  readOnly?: boolean
  /** Quebrar linhas longas (notas de texto); código fica sem quebra. */
  wrap?: boolean
  className?: string
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void
  /** Recebe os comandos do editor (inserir texto, ir para uma linha) enquanto ele existir. */
  apiRef?: MutableRefObject<EditorApi | null>
  /** Avisa em que linha o cursor está (0 = primeira), quando ela muda. */
  onCursorLine?: (line: number) => void
  /** Linha e coluna do cursor (a partir de 1), a cada movimento. */
  onCursorPos?: (line: number, col: number) => void
  /** Linguagem "sql": dialeto e tabelas/colunas para o autocomplete. */
  sqlDialect?: 'mysql' | 'postgres' | 'sqlite'
  sqlSchema?: Record<string, string[]>
}

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'rgb(var(--bg))', color: 'rgb(var(--ink))' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: "'JetBrains Mono Variable', Consolas, monospace", lineHeight: '1.7' },
  '.cm-content': { padding: '12px 0', caretColor: 'rgb(var(--ink))' },
  '.cm-line': { padding: '0 12px' },
  '.cm-gutters': {
    backgroundColor: 'rgb(var(--bg))',
    color: 'rgb(var(--ink-faint))',
    borderRight: '1px solid rgb(var(--line))',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 12px' },
  '.cm-activeLine': { backgroundColor: 'rgb(var(--surface-1) / 0.7)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'rgb(var(--ink-muted))' },
  '.cm-cursor': { borderLeftColor: 'rgb(var(--ink))' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'rgb(var(--accent) / 0.28) !important',
  },
  '.cm-selectionMatch': { backgroundColor: 'rgb(var(--accent) / 0.14)' },
  '.cm-matchingBracket': { backgroundColor: 'rgb(var(--accent) / 0.2)', outline: 'none' },
  '.cm-foldGutter .cm-gutterElement': { padding: '0 4px', cursor: 'pointer' },
  '.cm-foldPlaceholder': {
    backgroundColor: 'rgb(var(--surface-2))',
    border: '1px solid rgb(var(--line))',
    color: 'rgb(var(--ink-muted))',
    padding: '0 6px',
  },
  '.cm-placeholder': { color: 'rgb(var(--ink-faint))' },
  '.cm-panels': { backgroundColor: 'rgb(var(--surface-1))', color: 'rgb(var(--ink))' },
  '.cm-panels.cm-panels-bottom': { borderTop: '1px solid rgb(var(--line))' },
  '.cm-search input, .cm-search button': { fontFamily: 'inherit' },
  '.cm-textfield': {
    backgroundColor: 'rgb(var(--bg))',
    border: '1px solid rgb(var(--line))',
    borderRadius: '6px',
    color: 'rgb(var(--ink))',
  },
  '.cm-button': {
    backgroundImage: 'none',
    backgroundColor: 'rgb(var(--surface-2))',
    border: '1px solid rgb(var(--line))',
    borderRadius: '6px',
    color: 'rgb(var(--ink))',
  },
  '.cm-searchMatch': { backgroundColor: 'rgb(var(--warn) / 0.3)' },
  '.cm-searchMatch-selected': { backgroundColor: 'rgb(var(--warn) / 0.55)' },
})

/**
 * Editor de código do app (CodeMirror 6): destaque de sintaxe por linguagem,
 * números de linha, dobrar blocos, buscar (Ctrl+F) e desfazer. Só o que está
 * na tela é desenhado, então arquivos com dezenas de milhares de linhas abrem
 * rápido. Tab indenta com 2 espaços.
 */
export function CodeEditor({
  value,
  onChange,
  language,
  label,
  placeholder,
  plain,
  readOnly,
  wrap,
  className,
  onKeyDown,
  apiRef,
  onCursorLine,
  onCursorPos,
  sqlDialect,
  sqlSchema,
}: CodeEditorProps) {
  const langExt = (): Extension =>
    plain
      ? []
      : language === 'sql' && sqlDialect
        ? sqlExtension(sqlDialect, sqlSchema)
        : languageExtension(language)
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const compartments = useRef({
    lang: new Compartment(),
    readOnly: new Compartment(),
    wrap: new Compartment(),
  })
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onCursorRef = useRef(onCursorLine)
  onCursorRef.current = onCursorLine
  const onPosRef = useRef(onCursorPos)
  onPosRef.current = onCursorPos
  /** Último texto que o editor mandou para fora: evita recolocar o próprio texto. */
  const lastEmitted = useRef(value)

  useEffect(() => {
    const c = compartments.current
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          foldGutter({ openText: '▾', closedText: '▸' }),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          highlightSelectionMatches(),
          EditorState.tabSize.of(2),
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap, ...foldKeymap]),
          syntaxHighlighting(codeHighlight),
          theme,
          c.lang.of(langExt()),
          c.readOnly.of(EditorState.readOnly.of(Boolean(readOnly))),
          c.wrap.of(wrap ? EditorView.lineWrapping : []),
          placeholder ? placeholderExt(placeholder) : [],
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false' }),
          EditorView.updateListener.of((u) => {
            if (onPosRef.current && (u.selectionSet || u.docChanged)) {
              const head = u.state.selection.main.head
              const line = u.state.doc.lineAt(head)
              onPosRef.current(line.number, head - line.from + 1)
            }
            if (onCursorRef.current && (u.selectionSet || u.docChanged)) {
              const line = u.state.doc.lineAt(u.state.selection.main.head).number - 1
              if (
                line !== u.startState.doc.lineAt(u.startState.selection.main.head).number - 1 ||
                u.docChanged
              )
                onCursorRef.current(line)
            }
            if (!u.docChanged) return
            const text = u.state.doc.toString()
            lastEmitted.current = text
            onChangeRef.current(text)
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
    // O editor é criado uma vez; as mudanças de props entram pelos efeitos abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Texto trocado por fora (abrir arquivo, Formatar): substitui o documento.
  useEffect(() => {
    const v = view.current
    if (!v || value === lastEmitted.current) return
    lastEmitted.current = value
    if (v.state.doc.toString() !== value)
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } })
  }, [value])

  useEffect(() => {
    view.current?.dispatch({
      effects: compartments.current.lang.reconfigure(langExt()),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- langExt depende só destes
  }, [language, plain, sqlDialect, sqlSchema])
  useEffect(() => {
    view.current?.dispatch({
      effects: compartments.current.readOnly.reconfigure(EditorState.readOnly.of(Boolean(readOnly))),
    })
  }, [readOnly])
  useEffect(() => {
    view.current?.dispatch({
      effects: compartments.current.wrap.reconfigure(wrap ? EditorView.lineWrapping : []),
    })
  }, [wrap])

  return (
    <div ref={host} onKeyDown={onKeyDown} className={cn('code-editor min-h-0 overflow-hidden', className)} />
  )
}
