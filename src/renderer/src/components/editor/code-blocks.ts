import { LanguageDescription } from '@codemirror/language'
import { classHighlighter, highlightCode } from '@lezer/highlight'
import { copyText } from '@/lib/clipboard'
import { codeLanguages } from './languages'

const ICON =
  '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/></svg>'

/** O canto de um bloco de código: a linguagem e o botão de copiar. */
export function codeBar(lang: string, onCopy: () => void): HTMLElement {
  const bar = document.createElement('span')
  bar.className = 'code-bar'
  bar.contentEditable = 'false'
  if (lang) {
    const label = document.createElement('span')
    label.textContent = lang
    bar.append(label)
  }
  const button = document.createElement('button')
  button.type = 'button'
  button.title = 'Copiar o código'
  button.setAttribute('aria-label', 'Copiar o código')
  button.innerHTML = ICON
  // Sem isto, o clique levaria o cursor para dentro do bloco.
  button.addEventListener('mousedown', (e) => e.preventDefault())
  button.addEventListener('click', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onCopy()
  })
  bar.append(button)
  return bar
}

/** Linguagens que `renderMarkdown` já devolve com cores. */
const COLORED = /^(json|sql|mysql|jsx?|tsx?|javascript|typescript|html|xml|css|ya?ml|md|markdown)$/

/**
 * Completa os blocos de código de um HTML já desenhado: linguagem, botão de copiar e as cores
 * das linguagens que `renderMarkdown` não conhece. Devolve a função que desfaz.
 */
export function decorateCodeBlocks(root: HTMLElement): () => void {
  let alive = true
  const bars: HTMLElement[] = []
  root.querySelectorAll<HTMLElement>('pre > code').forEach((code) => {
    const lang = /language-([^\s]+)/.exec(code.className)?.[1] ?? ''
    if (lang === 'mermaid') return
    const text = (code.textContent ?? '').replace(/\n$/, '')
    const bar = codeBar(lang === 'text' ? '' : lang, () => void copyText(text, 'Código copiado'))
    code.parentElement!.append(bar)
    bars.push(bar)
    const language = COLORED.test(lang)
      ? null
      : LanguageDescription.matchLanguageName(codeLanguages, lang, false)
    if (language)
      void language.load().then((support) => {
        if (alive) code.replaceChildren(...colored(text, support.language.parser.parse(text)))
      })
  })
  return () => {
    alive = false
    bars.forEach((b) => b.remove())
  }
}

function colored(text: string, tree: Parameters<typeof highlightCode>[1]): Node[] {
  const out: Node[] = []
  highlightCode(
    text,
    tree,
    classHighlighter,
    (part, classes) => {
      const node = document.createTextNode(part)
      if (!classes) return void out.push(node)
      const span = document.createElement('span')
      span.className = classes
      span.append(node)
      out.push(span)
    },
    () => out.push(document.createTextNode('\n')),
  )
  return out
}
