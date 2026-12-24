import type { Extension, Range } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view' // prettier-ignore
import { codeTitles, commentBullet, isCodeRule, lineKind, lineSpans, type SpanKind } from '@/lib/note-text'

/** Cores das notas que não são Markdown. Só aparência: o texto do arquivo fica como está. */

class RuleWidget extends WidgetType {
  override eq() {
    return true
  }
  override toDOM() {
    const el = document.createElement('span')
    el.className = 'cm-nt-rule'
    return el
  }
  override ignoreEvent() {
    return false
  }
}
class BulletWidget extends WidgetType {
  override eq() {
    return true
  }
  override toDOM() {
    const el = document.createElement('span')
    el.className = 'cm-nt-marker'
    el.textContent = '•'
    return el
  }
  override ignoreEvent() {
    return false
  }
}
const rule = Decoration.replace({ widget: new RuleWidget() })
const bullet = Decoration.replace({ widget: new BulletWidget() })
const lineClass = (cls: string) => Decoration.line({ class: cls })
const LINES = {
  first: lineClass('cm-nt-title cm-nt-first'),
  title: lineClass('cm-nt-title'),
  command: lineClass('cm-nt-command'),
}
const span = (cls: string) => Decoration.mark({ class: `cm-nt-${cls}` })
const SPANS = Object.fromEntries(
  ['marker', 'name', 'date', 'money', 'phone', 'bin', 'flag'].map((k) => [k, span(k)]),
) as Record<SpanKind, Decoration>
const link = (target: string) =>
  Decoration.mark({
    class: 'cm-nt-link',
    attributes: { 'data-link': target, title: 'Ctrl+clique para abrir' },
  })
const titleMark = span('title')
const tagMark = span('tag')
const callMark = span('call')

/** O cursor ou a seleção toca a linha: ali o texto aparece como está no arquivo. */
const touches = (view: EditorView, from: number, to: number): boolean =>
  view.hasFocus && view.state.selection.ranges.some((r) => r.from <= to && r.to >= from)

function textDecorations(view: EditorView): DecorationSet {
  const { doc } = view.state
  const out: Range<Decoration>[] = []
  for (const visible of view.visibleRanges) {
    const last = doc.lineAt(visible.to).number
    for (let n = doc.lineAt(visible.from).number; n <= last; n++) {
      const l = doc.line(n)
      const kind = lineKind(
        l.text,
        n > 1 ? doc.line(n - 1).text : undefined,
        n < doc.lines ? doc.line(n + 1).text : undefined,
      )
      if (kind === 'rule') {
        if (!touches(view, l.from, l.to)) out.push(rule.range(l.from, l.to))
        continue
      }
      if (kind !== 'text') out.push(LINES[kind].range(l.from))
      for (const s of lineSpans(l.text, kind)) {
        const text = l.text.slice(s.from, s.to)
        const deco = s.kind === 'link' ? link(text.includes('://') ? text : `mailto:${text}`) : SPANS[s.kind]
        out.push(deco.range(l.from + s.from, l.from + s.to))
      }
    }
  }
  return Decoration.set(out, true)
}

function codeDecorations(view: EditorView, titles: ReturnType<typeof codeTitles>): DecorationSet {
  const { doc } = view.state
  const tree = syntaxTree(view.state)
  const out: Range<Decoration>[] = []
  for (const visible of view.visibleRanges) {
    const last = doc.lineAt(visible.to).number
    for (let n = doc.lineAt(visible.from).number; n <= last; n++) {
      const l = doc.line(n)
      if (isCodeRule(l.text)) {
        if (!touches(view, l.from, l.to)) out.push(rule.range(l.from, l.to))
        continue
      }
      const title = titles.get(n - 1)
      if (title) {
        if (title.tag > title.from) out.push(tagMark.range(l.from + title.from, l.from + title.tag))
        if (title.tag < l.length) out.push(titleMark.range(l.from + title.tag, l.to))
        continue
      }
      const at = commentBullet(l.text)
      if (at >= 0) {
        if (!touches(view, l.from, l.to)) out.push(bullet.range(l.from + at, l.from + at + 1))
        continue
      }
      // NOW(), LAST_INSERT_ID(): o analisador de SQL não distingue uma função de um nome comum.
      for (const m of l.text.matchAll(/\b[A-Z][A-Z_\d]+(?=\()/g)) {
        const from = l.from + m.index
        if (/^(Identifier|VariableName)$/.test(tree.resolveInner(from, 1).name))
          out.push(callMark.range(from, from + m[0].length))
      }
    }
  }
  return Decoration.set(out, true)
}

const stale = (u: ViewUpdate): boolean =>
  u.docChanged || u.viewportChanged || u.selectionSet || u.focusChanged

const openLinks = EditorView.domEventHandlers({
  mousedown: (e) => {
    if (!(e.ctrlKey || e.metaKey)) return false
    const target = (e.target as HTMLElement).closest<HTMLElement>('.cm-nt-link')?.dataset.link
    if (!target) return false
    e.preventDefault()
    window.open(target)
    return true
  },
})

/** Texto comum: títulos, listas, "nome: valor", links, datas, valores e comandos. */
export const textColors: Extension = [
  ViewPlugin.define(
    (view) => ({
      decorations: textDecorations(view),
      update(u) {
        if (stale(u)) this.decorations = textDecorations(u.view)
      },
    }),
    { decorations: (v) => v.decorations },
  ),
  openLinks,
]

/** Código: os títulos entre traços ganham destaque, e os traços viram uma linha fina. */
export const codeColors: Extension = ViewPlugin.define(
  (view) => {
    let titles = codeTitles(view.state.doc.toString().split('\n'))
    return {
      decorations: codeDecorations(view, titles),
      update(u: ViewUpdate) {
        if (u.docChanged) titles = codeTitles(u.state.doc.toString().split('\n'))
        if (stale(u) || syntaxTree(u.startState) !== syntaxTree(u.state))
          this.decorations = codeDecorations(u.view, titles)
      },
    }
  },
  { decorations: (v) => v.decorations },
)
