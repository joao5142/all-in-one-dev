import { EditorView } from '@codemirror/view'

/** Aparência dos editores de código do app, tirada das variáveis do tema. */
export const codeTheme = EditorView.theme({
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
