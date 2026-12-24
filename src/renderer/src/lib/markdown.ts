import DOMPurify from 'dompurify'
import { marked } from 'marked'
import { isLoopbackUrl } from '@shared/net'
import { highlightCode } from '@/lib/langkit/langkit'

/** Nome do bloco ```lang → linguagem do destaque. */
const FENCE: Record<string, string> = {
  json: 'json',
  sql: 'sql',
  mysql: 'sql',
  js: 'javascript',
  javascript: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  typescript: 'typescript',
  tsx: 'typescript',
  html: 'html',
  xml: 'xml',
  css: 'css',
  yaml: 'yaml',
  yml: 'yaml',
  md: 'markdown',
  markdown: 'markdown',
  sh: 'shell',
  bash: 'shell',
  shell: 'shell',
  zsh: 'shell',
  powershell: 'shell',
  ps1: 'shell',
  cmd: 'shell',
  dockerfile: 'shell',
  docker: 'shell',
}

const escape = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

marked.setOptions({ gfm: true, breaks: true })
marked.use({
  renderer: {
    // Blocos de código com cores (o bloco mermaid fica como está: quem mostra a nota desenha o diagrama).
    code({ text, lang }) {
      const name = (lang ?? '').trim().split(/\s+/)[0].toLowerCase()
      if (name === 'mermaid') return false
      const language = FENCE[name] ?? (name ? name : 'text')
      return `<pre class="code-hl"><code class="language-${escape(name || 'text')}">${highlightCode(text, language)}</code></pre>\n`
    },
  },
})

/**
 * Imagem da internet vira um link com o endereço: carregar a imagem sozinho
 * mandaria dados para fora (um texto malicioso, ou um modelo enganado, poderia
 * colocar dados no endereço). Imagens embutidas (data:) e locais continuam.
 */
/** Tem esquema (https:, file:, …) ou começa com // : aponta para fora da nota. */
const ABSOLUTE = /^([a-z][a-z0-9+.-]*:|\/\/)/i
/** Links que o app abre no navegador: https, mailto e http deste computador. */
const openable = (href: string): boolean =>
  /^(https:|mailto:)/i.test(href) || (/^http:\/\//i.test(href) && isLoopbackUrl(href))

/** Texto escrito por um modelo: links para fora viram texto (com o endereço à vista), sem clique. */
let untrustedMode = false

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (untrustedMode && (node.nodeName === 'A' || node.nodeName === 'IMG')) {
    const target = (
      (node.nodeName === 'A' ? node.getAttribute('href') : node.getAttribute('src')) ?? ''
    ).trim()
    if (target && ABSOLUTE.test(target) && !/^data:image\//i.test(target)) {
      const span = node.ownerDocument.createElement('span')
      span.className = 'ext-link'
      span.setAttribute('title', `${target}\n(link escrito pelo modelo: copie se quiser abrir)`)
      const label =
        node.nodeName === 'IMG' ? `🖼 ${node.getAttribute('alt') || 'imagem'}` : node.textContent || target
      span.textContent = `${label} ‹${hostOf(target)}›`
      node.replaceWith(span)
      return
    }
  }
  if (node.nodeName === 'IMG') {
    const src = (node.getAttribute('src') ?? '').trim()
    // Sem src (imagem do cofre, carregada depois pelo app), embutida ou caminho relativo: fica.
    if (!src || /^(data:image\/|blob:)/i.test(src) || !ABSOLUTE.test(src)) return
    const link = node.ownerDocument.createElement('a')
    if (/^https:\/\//i.test(src)) link.setAttribute('href', src)
    link.setAttribute('title', src)
    link.setAttribute('rel', 'noopener noreferrer')
    link.textContent = `🖼 ${node.getAttribute('alt') || 'imagem externa'} (${hostOf(src)})`
    node.replaceWith(link)
    return
  }
  if (node.nodeName === 'A') {
    const href = (node.getAttribute('href') ?? '').trim()
    // Link para fora só se o app abre (https, mailto, http deste computador); relativo e âncora ficam.
    if (href && ABSOLUTE.test(href) && !openable(href)) node.removeAttribute('href')
    node.setAttribute('rel', 'noopener noreferrer')
    if (href && ABSOLUTE.test(href)) node.setAttribute('title', href)
  }
})

function hostOf(src: string): string {
  try {
    return new URL(src).host || 'endereço inválido'
  } catch {
    return 'endereço inválido'
  }
}

const PURIFY = {
  // Sem CSS solto (pode buscar fundo na internet) nem formulários, quadros e metadados.
  FORBID_TAGS: [
    'style',
    'form',
    'button',
    'iframe',
    'frame',
    'object',
    'embed',
    'base',
    'meta',
    'link',
    'svg',
    'math',
  ],
  FORBID_ATTR: ['style', 'srcset', 'action', 'formaction', 'background', 'ping', 'poster'],
}

/**
 * Markdown → HTML seguro (sem scripts, CSS, formulários nem imagens da internet).
 * `untrusted`: texto que veio de um modelo (assistente, agente SQL). Links para
 * fora não ficam clicáveis: uma instrução escondida num arquivo ou numa tabela
 * poderia fazer o modelo montar um link com dados no endereço.
 */
export function renderMarkdown(source: string, opts: { untrusted?: boolean } = {}): string {
  untrustedMode = Boolean(opts.untrusted)
  try {
    return DOMPurify.sanitize(marked.parse(source, { async: false }), PURIFY)
  } finally {
    untrustedMode = false
  }
}

const TASK_LINE = /^(\s*(?:[-*+]|\d+[.)])\s+\[)([ xX])(\])/

/**
 * Marca ou desmarca a `index`-ésima tarefa (`- [ ]`) do Markdown, na mesma ordem
 * em que as caixas aparecem no HTML. Blocos de código não contam. Devolve o texto novo,
 * ou o mesmo texto se a tarefa não existir.
 */
export function toggleTaskAt(source: string, index: number): string {
  const lines = source.split('\n')
  let fence: string | null = null
  let seen = 0
  for (let i = 0; i < lines.length; i++) {
    const f = /^\s*(```|~~~)/.exec(lines[i])
    if (f) {
      if (!fence) fence = f[1]
      else if (f[1] === fence) fence = null
      continue
    }
    if (fence) continue
    const m = TASK_LINE.exec(lines[i])
    if (!m) continue
    if (seen++ === index) {
      lines[i] = lines[i].replace(
        TASK_LINE,
        (_a, open: string, mark: string, close: string) => `${open}${mark === ' ' ? 'x' : ' '}${close}`,
      )
      return lines.join('\n')
    }
  }
  return source
}

/**
 * Deixa as caixas de tarefa de um HTML gerado por `renderMarkdown` clicáveis: a linha
 * inteira marca e desmarca, e `onToggle` recebe a posição da tarefa (para `toggleTaskAt`).
 */
export function wireTaskCheckboxes(root: HTMLElement, onToggle: (index: number) => void): () => void {
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
  const cleanups = boxes.map((box, index) => {
    box.disabled = false
    const item = box.closest('li') ?? box
    item.classList.add('md-task')
    const onClick = (e: Event) => {
      if (e.target !== box && (e.target as HTMLElement).closest('a, button')) return
      // Acabou de selecionar um trecho para copiar: não é um clique.
      if (e.target !== box && !(window.getSelection()?.isCollapsed ?? true)) return
      e.preventDefault()
      onToggle(index)
    }
    item.addEventListener('click', onClick)
    return () => item.removeEventListener('click', onClick)
  })
  return () => cleanups.forEach((c) => c())
}
