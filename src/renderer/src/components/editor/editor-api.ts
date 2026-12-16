import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

/** O que uma tela pode pedir a um editor já montado. */
export interface EditorApi {
  /** Insere o texto na posição do cursor (substitui a seleção). */
  insert: (text: string) => void
  /** Põe o cursor na linha (0 = primeira), rola até ela e foca o editor. */
  revealLine: (line: number) => void
  focus: () => void
  /** Texto selecionado (vazio se nada). */
  selection: () => string
}

export function editorApi(view: EditorView): EditorApi {
  return {
    insert: (text) => {
      view.dispatch(view.state.replaceSelection(text), { scrollIntoView: true })
      view.focus()
    },
    revealLine: (line) => {
      const n = Math.min(Math.max(line + 1, 1), view.state.doc.lines)
      const pos = view.state.doc.line(n).from
      view.dispatch({
        selection: EditorSelection.cursor(pos),
        effects: EditorView.scrollIntoView(pos, { y: 'start', yMargin: 24 }),
      })
      view.focus()
    },
    focus: () => view.focus(),
    selection: () => {
      const { from, to } = view.state.selection.main
      return view.state.sliceDoc(from, to)
    },
  }
}
