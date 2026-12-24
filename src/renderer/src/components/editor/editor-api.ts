import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { insertBlock, setBlock, toggleMark, type Block, type Mark } from './markdown-commands'

/** O que uma tela pode pedir a um editor já montado. */
export interface EditorApi {
  /** Insere o texto na posição do cursor (substitui a seleção). */
  insert: (text: string) => void
  /** Põe o cursor na linha (0 = primeira), rola até ela e foca o editor. */
  revealLine: (line: number) => void
  focus: () => void
  /** Texto selecionado (vazio se nada). */
  selection: () => string
  /** Apaga o que está selecionado (para recortar). */
  removeSelection: () => void
  selectAll: () => void
  /** Markdown: marca em volta da seleção, tipo da linha e bloco em linhas próprias. */
  mark: (mark: Mark) => void
  block: (block: Block) => void
  insertBlock: (template: string) => void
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
    removeSelection: () => {
      view.dispatch(view.state.replaceSelection(''))
      view.focus()
    },
    selectAll: () => {
      view.dispatch({ selection: EditorSelection.range(0, view.state.doc.length) })
      view.focus()
    },
    mark: (mark) => toggleMark(view, mark),
    block: (block) => setBlock(view, block),
    insertBlock: (template) => insertBlock(view, template),
  }
}
