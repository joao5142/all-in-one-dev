import type { Mermaid } from 'mermaid'

/**
 * Mermaid de verdade (a biblioteca oficial, a mesma do mermaid.live), carregado
 * só quando um diagrama aparece pela primeira vez: o pacote é grande.
 *
 * As cores seguem o tema do app (Papel, Grafite, Meia-noite) a partir das
 * variáveis CSS; o código do diagrama pode trocar cores com `box`, `rect`,
 * `style` e `classDef`, como no Mermaid normal.
 */

let loading: Promise<Mermaid> | null = null
let configuredFor = ''
/** O Mermaid não aguenta dois `render` ao mesmo tempo: as chamadas entram numa fila. */
let queue: Promise<unknown> = Promise.resolve()
let seq = 0

function load(): Promise<Mermaid> {
  loading ??= import('mermaid').then((m) => m.default)
  return loading
}

/** "R G B" de uma variável do tema → "#rrggbb". */
function cssColor(name: string, fallback: string): string {
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
  const parts = raw.split(/\s+/).map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return fallback
  return '#' + parts.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')
}

/** Mistura duas cores "#rrggbb" (t = 0 → a, 1 → b). */
function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16))
  return (
    '#' +
    pa
      .map((v, i) =>
        Math.round(v + (pb[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

export interface MermaidLook {
  /** `transparent` exporta sem fundo; `paper` força o tema claro (para documentos). */
  background?: 'theme' | 'paper'
}

function themeVariables(look: MermaidLook) {
  const paper = look.background === 'paper'
  const dark = !paper && document.documentElement.dataset.theme !== 'papel'
  const bg = paper ? '#ffffff' : cssColor('surface-1', dark ? '#171a21' : '#ffffff')
  const ink = paper ? '#1b1d22' : cssColor('ink', dark ? '#e7e9ee' : '#1b1d22')
  const muted = paper ? '#59606c' : cssColor('ink-muted', '#9ba1ae')
  const line = paper ? '#c9c5ba' : cssColor('line', '#2a2f3a')
  const hue = paper ? '#b0367a' : cssColor('hue-diagrams', dark ? '#ec8cc4' : '#b0367a')
  const node = mix(bg, hue, dark ? 0.16 : 0.1)
  return {
    darkMode: dark,
    background: bg,
    fontFamily: 'Inter Variable, Inter, system-ui, sans-serif',
    fontSize: '14px',
    primaryColor: node,
    primaryBorderColor: hue,
    primaryTextColor: ink,
    secondaryColor: mix(bg, muted, 0.12),
    tertiaryColor: mix(bg, ink, 0.04),
    lineColor: muted,
    textColor: ink,
    mainBkg: node,
    nodeBorder: hue,
    clusterBkg: mix(bg, ink, 0.04),
    clusterBorder: line,
    edgeLabelBackground: bg,
    // Sequência
    actorBkg: node,
    actorBorder: hue,
    actorTextColor: ink,
    actorLineColor: line,
    signalColor: muted,
    signalTextColor: ink,
    labelBoxBkgColor: mix(bg, ink, 0.06),
    labelBoxBorderColor: muted,
    labelTextColor: ink,
    loopTextColor: muted,
    noteBkgColor: mix(bg, '#f0b45c', dark ? 0.18 : 0.25),
    noteBorderColor: mix(bg, '#f0b45c', 0.7),
    noteTextColor: ink,
    activationBkgColor: mix(bg, hue, 0.25),
    activationBorderColor: hue,
    sequenceNumberColor: dark ? '#14161b' : '#ffffff',
    // Estados, classes, ER, Gantt
    labelColor: ink,
    altBackground: mix(bg, ink, 0.04),
    attributeBackgroundColorOdd: bg,
    attributeBackgroundColorEven: mix(bg, ink, 0.04),
    sectionBkgColor: mix(bg, hue, 0.08),
    altSectionBkgColor: bg,
    taskBkgColor: node,
    taskBorderColor: hue,
    taskTextColor: ink,
    taskTextDarkColor: ink,
    activeTaskBkgColor: mix(bg, hue, 0.35),
    activeTaskBorderColor: hue,
    doneTaskBkgColor: mix(bg, muted, 0.25),
    doneTaskBorderColor: muted,
    critBkgColor: mix(bg, '#f38b6d', 0.35),
    critBorderColor: '#f38b6d',
    todayLineColor: hue,
    gridColor: line,
  }
}

async function configure(look: MermaidLook): Promise<Mermaid> {
  const mermaid = await load()
  const key = `${document.documentElement.dataset.theme}|${look.background ?? 'theme'}`
  if (key !== configuredFor) {
    mermaid.initialize({
      startOnLoad: false,
      // "strict": sem scripts nem cliques que rodem código dentro do diagrama.
      securityLevel: 'strict',
      theme: 'base',
      themeVariables: themeVariables(look),
      sequence: { showSequenceNumbers: false, mirrorActors: true, actorMargin: 60 },
      flowchart: { curve: 'basis', htmlLabels: true },
      // O Gantt mede a largura da tela na hora de desenhar; fora da tela sairia minúsculo.
      gantt: { useWidth: 960, barHeight: 24, fontSize: 13, sectionFontSize: 13 },
    })
    configuredFor = key
  }
  return mermaid
}

export type MermaidResult = { ok: true; svg: string; kind: string } | { ok: false; error: string }

/** Desenha o código Mermaid e devolve o SVG (ou a mensagem de erro, em uma linha útil). */
export function renderMermaid(code: string, look: MermaidLook = {}): Promise<MermaidResult> {
  const job = queue.then(async (): Promise<MermaidResult> => {
    const source = code.trim()
    if (!source) return { ok: false, error: 'Diagrama vazio.' }
    const mermaid = await configure(look)
    const id = `mmd-${Date.now().toString(36)}-${seq++}`
    try {
      const parsed = await mermaid.parse(source)
      const { svg } = await mermaid.render(id, source)
      return { ok: true, svg, kind: parsed ? (parsed as { diagramType: string }).diagramType : '' }
    } catch (err) {
      // O Mermaid deixa um elemento de erro solto no <body> quando falha.
      document.getElementById(id)?.remove()
      document.getElementById(`d${id}`)?.remove()
      return { ok: false, error: describeError(err) }
    }
  })
  queue = job.catch(() => undefined)
  return job
}

function describeError(err: unknown): string {
  const text = err instanceof Error ? err.message : String(err)
  const line = /line (\d+)/i.exec(text)?.[1]
  const expecting = /Expecting ([^\n]+)/.exec(text)?.[1]
  const first = text.split('\n').find((l) => l.trim() && !/^-+\^?$/.test(l.trim())) ?? text
  if (/No diagram type detected/i.test(text))
    return 'Comece com o tipo do diagrama, ex.: sequenceDiagram, flowchart TD, classDiagram.'
  if (line)
    return `Erro na linha ${line}${expecting ? `: esperava ${expecting.replace(/, got .*$/, '').slice(0, 80)}` : ''}.`
  return first.slice(0, 200)
}

/** Nome do tipo em português, para o rodapé. */
export const MERMAID_KIND: Record<string, string> = {
  sequence: 'Sequência',
  flowchart: 'Fluxograma',
  'flowchart-v2': 'Fluxograma',
  'flowchart-elk': 'Fluxograma',
  class: 'Classes (UML)',
  classDiagram: 'Classes (UML)',
  stateDiagram: 'Estados',
  state: 'Estados',
  er: 'Entidade-relacionamento',
  gantt: 'Gantt',
  mindmap: 'Mapa mental',
  journey: 'Jornada',
  pie: 'Pizza',
  timeline: 'Linha do tempo',
  gitGraph: 'Git',
  quadrantChart: 'Quadrantes',
  c4: 'C4',
  requirement: 'Requisitos',
}
