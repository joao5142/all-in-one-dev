/** Tipos públicos do langkit.js (implementação em JavaScript). */

export type LangId =
  'json' | 'sql' | 'javascript' | 'typescript' | 'html' | 'xml' | 'css' | 'yaml' | 'markdown' | 'text'

export interface LangInfo {
  id: LangId
  label: string
  ext: string
}

export interface LineDiffStats {
  added: number
  removed: number
  changed: number
  equal: number
}

export interface LineDiff {
  stats: LineDiffStats
  identical: boolean
  /** HTML do diff lado a lado; `context` = linhas iguais mantidas ao redor (Infinity = tudo). */
  html(context?: number): string
  rangeHTML(from: number, to: number): string
}

export const LANGS: LangInfo[]
export function langInfo(id: string): LangInfo
export function langLabel(id: string): string
export function langExt(id: string): string
export function langFromFilename(path: string): LangId | null
export function detectLanguage(text: string): LangId
/** HTML escapado com <span class="tok-*"> para o destaque. */
export function highlightCode(text: string, lang: string): string
export function formatCode(lang: string, text: string): string
export function minifyCode(lang: string, text: string): string
export function createLineDiff(a: string, b: string, lang: string, opts?: { ignoreWs?: boolean }): LineDiff
export function esc(text: string): string
