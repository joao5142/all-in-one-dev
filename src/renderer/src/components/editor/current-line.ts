import type { EditorState, Extension } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet } from '@codemirror/view'

const here = Decoration.line({ class: 'cm-line-now' })
const mark = (state: EditorState): DecorationSet =>
  Decoration.set(here.range(state.doc.lineAt(state.selection.main.head).from))

/** A linha do cursor com um traço ao lado (em globals.css), no lugar de uma faixa por trás do texto. */
export const currentLine: Extension = ViewPlugin.define(
  (view) => ({
    decorations: mark(view.state),
    update(u) {
      if (u.docChanged || u.selectionSet) this.decorations = mark(u.state)
    },
  }),
  { decorations: (v) => v.decorations },
)

/** Avisa em que linha o cursor está (0 = primeira), quando ela muda. */
export const onLine = (tell: (line: number) => void): Extension =>
  EditorView.updateListener.of((u) => {
    if (!u.docChanged && !u.selectionSet) return
    const at = (s: EditorState) => s.doc.lineAt(s.selection.main.head).number - 1
    if (at(u.state) !== at(u.startState)) tell(at(u.state))
  })
