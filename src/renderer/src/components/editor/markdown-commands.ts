import { EditorSelection, type ChangeSpec } from '@codemirror/state'
import { keymap, type EditorView } from '@codemirror/view'

export type Mark = '**' | '*' | '~~' | '==' | '`'

/** Liga ou desliga uma marca (negrito, código…) em volta de cada seleção. */
export function toggleMark(view: EditorView, mark: Mark): boolean {
  const { state } = view
  const n = mark.length
  view.dispatch(
    state.changeByRange((range) => {
      const { from, to } = range
      const text = state.sliceDoc(from, to)
      // O itálico (*) não pode confundir com o negrito (**) que já está ali.
      const outside =
        state.sliceDoc(from - n, from) === mark &&
        state.sliceDoc(to, to + n) === mark &&
        !(mark === '*' && state.sliceDoc(from - 2, from) === '**' && state.sliceDoc(from - 3, from) !== '***')
      if (outside)
        return {
          changes: [
            { from: from - n, to: from },
            { from: to, to: to + n },
          ],
          range: EditorSelection.range(from - n, to - n),
        }
      const inside = text.length >= 2 * n && text.startsWith(mark) && text.endsWith(mark)
      if (inside && !(mark === '*' && text.startsWith('**') && !text.startsWith('***')))
        return {
          changes: { from, to, insert: text.slice(n, -n) },
          range: EditorSelection.range(from, to - 2 * n),
        }
      return {
        changes: [
          { from, insert: mark },
          { from: to, insert: mark },
        ],
        range: EditorSelection.range(from + n, to + n),
      }
    }),
    { scrollIntoView: true, userEvent: 'input' },
  )
  view.focus()
  return true
}

export type Block = 'text' | 'h1' | 'h2' | 'h3' | 'h4' | 'bullet' | 'number' | 'task' | 'quote'

const PREFIX: Record<Block, string> = {
  text: '',
  h1: '# ',
  h2: '## ',
  h3: '### ',
  h4: '#### ',
  bullet: '- ',
  number: '1. ',
  task: '- [ ] ',
  quote: '> ',
}
const ANY_PREFIX = /^(\s*)(?:#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?/

/** Troca o tipo das linhas selecionadas: título, lista, tarefa, citação ou texto. */
export function setBlock(view: EditorView, block: Block): void {
  const { state } = view
  const { from, to } = state.selection.main
  const first = state.doc.lineAt(from).number
  const last = state.doc.lineAt(to).number
  const changes: ChangeSpec[] = []
  let count = 0
  for (let n = first; n <= last; n++) {
    const line = state.doc.line(n)
    if (!line.text.trim() && last > first) continue
    const m = ANY_PREFIX.exec(line.text)!
    const prefix = block === 'number' ? `${++count}. ` : PREFIX[block]
    changes.push({ from: line.from, to: line.from + m[0].length, insert: m[1] + prefix })
  }
  view.dispatch({ changes, scrollIntoView: true, userEvent: 'input' })
  view.focus()
}

/**
 * Insere um bloco (tabela, código, régua) em linhas próprias, com uma linha em branco em volta.
 * `|` marca onde o cursor fica; sem ele, no fim.
 */
export function insertBlock(view: EditorView, template: string): void {
  const { state } = view
  const { from, to } = state.selection.main
  const selected = state.sliceDoc(from, to)
  const before = state.sliceDoc(Math.max(0, from - 2), from)
  const lead = from === 0 || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
  const tail = state.sliceDoc(to, to + 1) === '\n' ? '\n' : '\n\n'
  const at = template.indexOf('|CURSOR|')
  const text = template.replace('|CURSOR|', selected)
  view.dispatch({
    changes: { from, to, insert: lead + text + tail },
    selection: { anchor: from + lead.length + (at < 0 ? text.length : at + selected.length) },
    scrollIntoView: true,
    userEvent: 'input',
  })
  view.focus()
}

/** Atalhos do Obsidian. Com o editor em foco, valem mais que os da tela (Ctrl+B esconde as pastas fora dele). */
export const markdownKeys = keymap.of([
  { key: 'Mod-b', run: (v) => toggleMark(v, '**'), stopPropagation: true, preventDefault: true },
  { key: 'Mod-i', run: (v) => toggleMark(v, '*'), stopPropagation: true, preventDefault: true },
])
