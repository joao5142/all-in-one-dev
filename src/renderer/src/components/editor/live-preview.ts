import type { EditorState } from '@codemirror/state'
import { StateEffect, StateField, type Extension, type Range, type Text } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view'
import { ensureSyntaxTree, HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'
import { copyText } from '@/lib/clipboard'
import { renderMarkdown } from '@/lib/markdown'
import { renderMermaid } from '@/lib/mermaid'
import { calloutTone } from '@/lib/wiki-markdown'
import { codeBar } from './code-blocks'
import { fenceHighlight } from './languages'
import { markdownKeys } from './markdown-commands'

/**
 * "Live Preview" do Obsidian em CodeMirror 6: o texto continua sendo o
 * Markdown do arquivo (nada é reescrito), mas fora da linha em que o cursor
 * está os símbolos somem e o resultado aparece: títulos grandes, negrito,
 * listas com marcador, caixas de tarefa, imagens, tabelas e diagramas Mermaid.
 * Clicar numa linha mostra o Markdown dela para editar.
 */
export interface LivePreviewOptions {
  /** Data URL (ou URL https) da imagem; null se não achou. */
  resolveImage: (target: string) => Promise<string | null>
  /** Ctrl+clique num link [[nota]] ou [texto](arquivo.md). */
  openLink: (target: string, heading: string | undefined, newTab: boolean) => void
}

// ------------------------------------------------------------------ widgets

class ImageWidget extends WidgetType {
  constructor(
    readonly target: string,
    readonly width: string | null,
    readonly opts: LivePreviewOptions,
  ) {
    super()
  }
  override eq(other: ImageWidget) {
    return other.target === this.target && other.width === this.width
  }
  override toDOM() {
    const wrap = document.createElement('span')
    wrap.className = 'cm-lp-image'
    const img = document.createElement('img')
    img.alt = this.target
    if (this.width) img.width = Number(this.width)
    wrap.appendChild(img)
    void this.opts.resolveImage(this.target).then((url) => {
      if (url) img.src = url
      else wrap.replaceChildren(missing(`Imagem não encontrada: ${this.target}`))
    })
    return wrap
  }
  override ignoreEvent() {
    return false
  }
}

class MermaidWidget extends WidgetType {
  constructor(readonly code: string) {
    super()
  }
  override eq(other: MermaidWidget) {
    return other.code === this.code
  }
  override toDOM() {
    const box = document.createElement('div')
    box.className = 'cm-lp-mermaid'
    box.textContent = 'Desenhando diagrama…'
    void renderMermaid(this.code).then((r) => {
      if (r.ok) box.innerHTML = r.svg
      else box.replaceChildren(missing(`Diagrama Mermaid com erro: ${r.error}`))
    })
    return box
  }
  override ignoreEvent() {
    return false
  }
}

/** No canto do bloco de código: a linguagem e o botão de copiar. */
class CodeBarWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly lang: string,
  ) {
    super()
  }
  override eq(other: CodeBarWidget) {
    return other.code === this.code && other.lang === this.lang
  }
  override toDOM() {
    return codeBar(this.lang, () => void copyText(this.code, 'Código copiado'))
  }
  override ignoreEvent() {
    return true
  }
}

class HtmlBlockWidget extends WidgetType {
  constructor(
    readonly markdown: string,
    readonly className: string,
  ) {
    super()
  }
  override eq(other: HtmlBlockWidget) {
    return other.markdown === this.markdown
  }
  override toDOM() {
    const box = document.createElement('div')
    box.className = this.className
    // Sanitizado pelo DOMPurify dentro de renderMarkdown.
    box.innerHTML = renderMarkdown(this.markdown)
    return box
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
    const s = document.createElement('span')
    s.className = 'cm-lp-bullet'
    s.textContent = '•'
    return s
  }
}

class HrWidget extends WidgetType {
  override eq() {
    return true
  }
  override toDOM() {
    const s = document.createElement('span')
    s.className = 'cm-lp-hr'
    return s
  }
}

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number,
  ) {
    super()
  }
  override eq(other: CheckboxWidget) {
    return other.checked === this.checked && other.pos === this.pos
  }
  override toDOM(view: EditorView) {
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.checked = this.checked
    box.className = 'cm-lp-task'
    box.setAttribute('aria-label', this.checked ? 'Desmarcar tarefa' : 'Marcar tarefa')
    box.addEventListener('mousedown', (e) => {
      e.preventDefault()
      view.dispatch({ changes: { from: this.pos + 1, to: this.pos + 2, insert: this.checked ? ' ' : 'x' } })
    })
    return box
  }
  override ignoreEvent() {
    return true
  }
}

function missing(text: string): HTMLElement {
  const el = document.createElement('span')
  el.className = 'cm-lp-missing'
  el.textContent = text
  return el
}

// ------------------------------------------------------------- decorações

const hide = Decoration.replace({})
const revealed = Decoration.mark({ class: 'cm-lp-symbol' })
const line = (cls: string) => Decoration.line({ class: cls })
const mark = (cls: string, attrs?: Record<string, string>) =>
  Decoration.mark({ class: cls, attributes: attrs })
const IMAGE = /\.(png|jpe?g|gif|webp|svg|jfif|bmp|avif)$/i

/** Linhas onde há cursor ou seleção: lá o Markdown aparece cru. */
function activeLines(state: EditorState): Set<number> {
  const out = new Set<number>()
  for (const r of state.selection.ranges) {
    const a = state.doc.lineAt(r.from).number
    const b = state.doc.lineAt(r.to).number
    for (let n = a; n <= b; n++) out.add(n)
  }
  return out
}

function build(state: EditorState, opts: LivePreviewOptions, focused: boolean): DecorationSet {
  const doc = state.doc
  // Sem foco, nada fica "ativo": a nota aparece toda formatada.
  const active = focused ? activeLines(state) : new Set<number>()
  const isActive = (from: number, to: number) => {
    const a = doc.lineAt(from).number
    const b = doc.lineAt(to).number
    for (let n = a; n <= b; n++) if (active.has(n)) return true
    return false
  }
  /** O cursor (ou a seleção) encosta neste trecho? Como no Obsidian, só ele mostra os símbolos. */
  const touched = (from: number, to: number) =>
    focused && state.selection.ranges.some((r) => r.from <= to && r.to >= from)
  const decos: Range<Decoration>[] = []
  /** Um símbolo do Markdown: some longe do cursor e entra suave quando ele chega. */
  const symbol = (from: number, to: number, shown: boolean) => {
    if (to > from) decos.push((shown ? revealed : hide).range(from, to))
  }
  const codeRanges: Array<[number, number]> = []
  const tree = ensureSyntaxTree(state, doc.length, 500)
  if (!tree) return Decoration.none

  tree.iterate({
    enter: (node) => {
      const { from, to, name } = node
      const lineActive = isActive(from, to)

      const heading = /^ATXHeading(\d)$/.exec(name)
      if (heading) {
        decos.push(line(`cm-lp-h cm-lp-h${heading[1]}`).range(doc.lineAt(from).from))
        return
      }
      switch (name) {
        case 'HeaderMark': {
          symbol(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to, lineActive)
          return
        }
        case 'EmphasisMark':
        case 'StrikethroughMark':
          symbol(from, to, touched(node.node.parent!.from, node.node.parent!.to))
          return
        case 'InlineCode':
          codeRanges.push([from, to])
          decos.push(mark('cm-lp-code').range(from, to))
          for (let c = node.node.firstChild; c; c = c.nextSibling)
            if (c.name === 'CodeMark') symbol(c.from, c.to, touched(from, to))
          return false
        case 'Link': {
          // Aviso do Obsidian ("> [!info] Título"): some o [!tipo] e o título fica em negrito.
          if (doc.sliceString(from, from + 2) === '[!') {
            const l = doc.lineAt(from)
            const after = doc.sliceString(to, to + 1) === ' ' ? to + 1 : to
            if (after < l.to) decos.push(mark('cm-lp-callout').range(after, l.to))
            // Sem título próprio, o tipo fica à vista no lugar dele.
            if (!lineActive && after < l.to) decos.push(hide.range(from, after))
            return false
          }
          const n = node.node
          const url = n.getChild('URL')
          // "[texto]" sozinho (sem endereço nem referência) é só texto entre colchetes, não um link.
          if (!url && !n.getChild('LinkLabel')) return false
          const target = url ? doc.sliceString(url.from, url.to).replace(/^<|>$/g, '') : ''
          const marks = n.getChildren('LinkMark')
          if (marks.length >= 2) {
            decos.push(
              mark('cm-lp-link', { 'data-link': target, title: 'Ctrl+clique para abrir' }).range(
                marks[0].to,
                marks[1].from,
              ),
            )
          }
          if (marks.length >= 2) {
            symbol(from, marks[0].to, touched(from, to))
            symbol(marks[1].from, to, touched(from, to))
          }
          return false
        }
        case 'Image': {
          const n = node.node
          const url = n.getChild('URL')
          const target = url ? doc.sliceString(url.from, url.to).replace(/^<|>$/g, '') : ''
          if (!target) return false
          const widget = new ImageWidget(target, null, opts)
          decos.push(
            lineActive
              ? Decoration.widget({ widget, side: 1 }).range(to)
              : Decoration.replace({ widget }).range(from, to),
          )
          return false
        }
        case 'ListMark': {
          const text = doc.sliceString(from, to)
          // Lista de tarefas: o marcador some, fica só a caixa.
          const task = /^ \[[ xX]\]/.test(doc.sliceString(to, to + 4))
          // O marcador e a caixa ficam enquanto se escreve o item; só abrem com o cursor neles.
          if (/^[-*+]$/.test(text) && !touched(from, task ? to + 4 : to)) {
            if (task) decos.push(hide.range(from, to + 1))
            else decos.push(Decoration.replace({ widget: new BulletWidget() }).range(from, to))
          } else if (/\d/.test(text)) decos.push(mark('cm-lp-number').range(from, to))
          return
        }
        case 'TaskMarker': {
          if (touched(doc.lineAt(from).from + /^\s*/.exec(doc.lineAt(from).text)![0].length, to)) return
          const checked = /x/i.test(doc.sliceString(from, to))
          decos.push(Decoration.replace({ widget: new CheckboxWidget(checked, from) }).range(from, to))
          if (checked) {
            const l = doc.lineAt(from)
            if (to + 1 < l.to) decos.push(mark('cm-lp-done').range(to + 1, l.to))
          }
          return
        }
        case 'Blockquote': {
          const a = doc.lineAt(from).number
          const b = doc.lineAt(to).number
          const kind = /^\s*>\s*\[!(\w+)\]/.exec(doc.line(a).text)?.[1]
          for (let n = a; n <= b; n++) {
            const edge = `${n === a ? ' cm-lp-box-first' : ''}${n === b ? ' cm-lp-box-last' : ''}`
            decos.push(
              line(kind ? `cm-lp-box callout-${calloutTone(kind)}${edge}` : 'cm-lp-quote').range(
                doc.line(n).from,
              ),
            )
          }
          return
        }
        case 'QuoteMark': {
          symbol(from, doc.sliceString(to, to + 1) === ' ' ? to + 1 : to, lineActive)
          return
        }
        case 'HorizontalRule':
          if (!lineActive) decos.push(Decoration.replace({ widget: new HrWidget() }).range(from, to))
          return
        case 'FencedCode': {
          codeRanges.push([from, to])
          const info = node.node.getChild('CodeInfo')
          const lang = info ? doc.sliceString(info.from, info.to).trim().toLowerCase() : ''
          if (lang === 'mermaid' && !lineActive) {
            const text = node.node.getChild('CodeText')
            const code = text ? doc.sliceString(text.from, text.to) : ''
            decos.push(Decoration.replace({ widget: new MermaidWidget(code), block: true }).range(from, to))
            return false
          }
          const text = node.node.getChild('CodeText')
          const first = doc.lineAt(from)
          const last = doc.lineAt(to)
          const closed = node.node.getChildren('CodeMark').length > 1 && last.number > first.number
          for (let n = first.number; n <= last.number; n++) {
            const at = n === first.number ? ' cm-lp-code-first' : n === last.number ? ' cm-lp-code-last' : ''
            decos.push(line(`cm-lp-codeblock${at}`).range(doc.line(n).from))
          }
          // Fora do bloco, as linhas das crases viram a borda dele, como no Obsidian.
          if (!lineActive) {
            decos.push(hide.range(from, first.to))
            if (closed) decos.push(hide.range(last.from, last.to))
          }
          const code = text ? doc.sliceString(text.from, text.to) : ''
          decos.push(
            Decoration.widget({ widget: new CodeBarWidget(code, lang.split(/\s+/)[0]!), side: 1 }).range(
              first.to,
            ),
          )
          return false
        }
        case 'Table': {
          codeRanges.push([from, to])
          if (!lineActive)
            decos.push(
              Decoration.replace({
                widget: new HtmlBlockWidget(doc.sliceString(from, to), 'cm-lp-table markdown'),
                block: true,
              }).range(from, to),
            )
          return false
        }
      }
    },
  })

  wikiDecorations(doc, opts, active, codeRanges, decos, touched, symbol)
  return Decoration.set(decos, true)
}

/** [[links]], ![[imagens]] e ==marcado== (o parser de Markdown não conhece). */
function wikiDecorations(
  doc: Text,
  opts: LivePreviewOptions,
  active: Set<number>,
  code: Array<[number, number]>,
  decos: Range<Decoration>[],
  touched: (from: number, to: number) => boolean,
  symbol: (from: number, to: number, shown: boolean) => void,
) {
  const inCode = (pos: number) => code.some(([a, b]) => pos >= a && pos < b)
  for (let n = 1; n <= doc.lines; n++) {
    const l = doc.line(n)
    const lineActive = active.has(n)
    for (const m of l.text.matchAll(/(!?)\[\[([^\]\n]+)\]\]/g)) {
      const from = l.from + m.index!
      if (inCode(from)) continue
      const to = from + m[0].length
      const inner = m[2]
      const pipe = inner.indexOf('|')
      const target = pipe < 0 ? inner : inner.slice(0, pipe)
      const extra = pipe < 0 ? null : inner.slice(pipe + 1)
      if (m[1] && IMAGE.test(target.trim())) {
        const width = extra && /^\d+/.test(extra) ? extra.split('x')[0]! : null
        const widget = new ImageWidget(target.trim(), width, opts)
        // Com o cursor na linha, o Markdown aparece e a imagem continua embaixo dele.
        decos.push(
          lineActive
            ? Decoration.widget({ widget, side: 1 }).range(to)
            : Decoration.replace({ widget }).range(from, to),
        )
        continue
      }
      const start = from + m[1].length + 2
      const labelFrom = pipe < 0 ? start : start + pipe + 1
      decos.push(
        mark('cm-lp-link cm-lp-wikilink', {
          'data-wiki': target.trim(),
          title: 'Ctrl+clique para abrir',
        }).range(labelFrom, to - 2),
      )
      symbol(from, labelFrom, touched(from, to))
      symbol(to - 2, to, touched(from, to))
    }
    for (const m of l.text.matchAll(/==([^=\n]+)==/g)) {
      const from = l.from + m.index!
      if (inCode(from)) continue
      const to = from + m[0].length
      decos.push(mark('cm-lp-highlight').range(from + 2, to - 2))
      symbol(from, from + 2, touched(from, to))
      symbol(to - 2, to, touched(from, to))
    }
  }
}

const setFocus = StateEffect.define<boolean>()
/** Guarda se o editor tem foco (sem foco, a nota aparece toda formatada). */
const focusField: StateField<boolean> = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => {
    for (const e of tr.effects) if (e.is(setFocus)) return e.value
    return v
  },
})

const setPressed = StateEffect.define<boolean>()
/** Botão do mouse apertado: nada muda de lugar até soltar, ou o texto fugiria debaixo do ponteiro. */
const pressedField: StateField<boolean> = StateField.define<boolean>({
  create: () => false,
  update: (v, tr) => {
    for (const e of tr.effects) if (e.is(setPressed)) return e.value
    return v
  },
})
const pressTracker = ViewPlugin.define((view) => {
  const release = () => {
    if (view.state.field(pressedField)) view.dispatch({ effects: setPressed.of(false) })
  }
  const press = (e: MouseEvent) => {
    if (e.button === 0) view.dispatch({ effects: setPressed.of(true) })
  }
  view.contentDOM.addEventListener('mousedown', press, true)
  // Depois do editor, que ainda acerta a seleção ao soltar.
  const events = ['mouseup', 'dragend', 'blur'] as const
  for (const e of events) window.addEventListener(e, release)
  return {
    destroy: () => {
      view.contentDOM.removeEventListener('mousedown', press, true)
      for (const e of events) window.removeEventListener(e, release)
    },
  }
})
const focusTracker = EditorView.focusChangeEffect.of((_state, focusing) => setFocus.of(focusing))

const highlight = HighlightStyle.define([
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.processingInstruction, color: 'rgb(var(--ink-faint))' },
  { tag: t.meta, color: 'rgb(var(--ink-faint))' },
  { tag: t.quote, color: 'rgb(var(--ink-muted))' },
  { tag: t.monospace, fontFamily: "'JetBrains Mono Variable', Consolas, monospace" },
])

const theme = EditorView.theme({
  '&': { color: 'rgb(var(--ink))', backgroundColor: 'transparent', fontSize: '15px', height: '100%' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.7', overflow: 'auto' },
  '.cm-content': {
    maxWidth: '780px',
    margin: '0 auto',
    padding: '24px 32px 40vh',
    caretColor: 'rgb(var(--hue))',
  },
  // A seleção é a do navegador, colada no texto: a do CodeMirror pinta a linha até a borda do
  // editor e passa por fora das caixas de código e de aviso.
  '.cm-content ::selection': { backgroundColor: 'rgb(var(--accent) / 0.3)' },
  '.cm-line': { padding: '0' },
})

/** Extensão completa do modo Editar da Wiki. */
export function livePreview(opts: LivePreviewOptions): Extension {
  const field = StateField.define<DecorationSet>({
    create: (state) => build(state, opts, false),
    update: (value, tr) => {
      if (!tr.docChanged && tr.state.field(pressedField)) return value
      const focusChanged = tr.effects.length > 0
      if (!tr.docChanged && !tr.selection && !focusChanged && !tr.reconfigured) return value
      return build(tr.state, opts, tr.state.field(focusField))
    },
    provide: (f) => EditorView.decorations.from(f),
  })
  return [
    focusField,
    pressedField,
    pressTracker,
    focusTracker,
    field,
    syntaxHighlighting(highlight),
    syntaxHighlighting(fenceHighlight),
    markdownKeys,
    theme,
    EditorView.lineWrapping,
    EditorView.domEventHandlers({
      mousedown: (e) => {
        if (!(e.ctrlKey || e.metaKey)) return false
        const el = (e.target as HTMLElement).closest<HTMLElement>('[data-wiki], [data-link]')
        if (!el) return false
        e.preventDefault()
        const raw = el.dataset.wiki ?? el.dataset.link ?? ''
        const hash = raw.indexOf('#')
        const target = hash < 0 ? raw : raw.slice(0, hash)
        const heading = hash < 0 ? undefined : raw.slice(hash + 1)
        if (/^(https?:|mailto:)/i.test(target)) window.open(target)
        else opts.openLink(target, heading, true)
        return true
      },
    }),
  ]
}
