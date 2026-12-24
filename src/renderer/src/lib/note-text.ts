/**
 * O que dá para reconhecer numa nota sem Markdown (.txt e código): títulos, comandos, pares
 * "nome: valor", datas, valores. Serve só para colorir e montar o índice; o arquivo não muda.
 */

export interface Section {
  /** Linha no texto (0 = primeira). */
  line: number
  text: string
  level: number
}

// ------------------------------------------------------------- Markdown

/** Títulos de uma nota em Markdown, com a linha de cada um. */
export function markdownSections(text: string): Section[] {
  const out: Section[] = []
  let fence = ''
  text.split('\n').forEach((raw, line) => {
    const mark = /^\s*(```|~~~)/.exec(raw)?.[1]
    if (mark) {
      if (!fence) fence = mark
      else if (fence === mark) fence = ''
      return
    }
    const m = fence ? null : /^(#{1,4})[ \t]+(.+?)[ \t#]*$/.exec(raw)
    if (m) out.push({ line, level: m[1]!.length, text: m[2]!.replace(/[*_`]|\[\[|\]\]/g, '').trim() })
  })
  return out
}

// ----------------------------------------------------------------- texto

export type LineKind = 'first' | 'title' | 'rule' | 'command' | 'text'

const RULE = /^\s*([-=*_~#])\1{3,}\s*$/
const LIST = /^(\s*)([-*•–]|\d{1,3}[.)])(?=\s+\S)/
const COMMAND =
  /^\s*(?:\$\s+\S|(?:docker|git|npm|npx|yarn|pnpm|bun|node|kubectl|aws|eas|gcloud|terraform|curl|wget|sudo|apt|brew|ssh|scp|psql|mysql|mysqldump|pip|php|composer|dotnet|cargo|chmod|chown|mkdir|cd|ls|cp|mv|rm|cat|grep|export|nmap|adb|flutter|python3?|make)\s+[\w.\-/~@$"':*])/
/** "Responsável: Marina". O endereço de um site ("https://…") não é um par. */
const PAIR = /^(\s*)([\p{L}\d][\p{L}\d .()/_-]{0,38}:)(?=\s+\S)/u

const upper = (s: string): boolean => /\p{Lu}{3,}/u.test(s) && !/\p{Ll}/u.test(s)
/** Uma chave ou código ("AKIA12XYZ") também vem em maiúsculas, mas não é um título. */
const hasCode = (s: string): boolean => /(?=\S*\d)(?=\S*\p{L})\S{6,}/u.test(s)

export function lineKind(line: string, prev: string | undefined, next: string | undefined): LineKind {
  const s = line.trim()
  if (!s) return 'text'
  if (RULE.test(s)) return 'rule'
  if (COMMAND.test(line) && !/[À-ú]|[.!?]$/.test(s)) return 'command'
  if (s.length > 60 || LIST.test(line) || /https?:\/\/|@\S+\.\S/.test(s)) return 'text'
  if (next !== undefined && RULE.test(next.trim())) return prev === undefined ? 'first' : 'title'
  const alone = !prev?.trim()
  const sentence = /[.!?;,]$/.test(s)
  if (prev === undefined && !sentence && next !== undefined && !next.trim() && !PAIR.test(line))
    return 'first'
  if (upper(s) && s.length > 3 && !hasCode(s) && !PAIR.test(line)) return 'title'
  if (/^[^.!?;]+:$/.test(s)) return 'title'
  // "Pendências", sozinha antes de uma lista.
  if (alone && !sentence && s.length <= 40 && /^\p{Lu}/u.test(s) && next && LIST.test(next)) return 'title'
  return 'text'
}

export type SpanKind = 'marker' | 'name' | 'link' | 'date' | 'money' | 'phone' | 'bin' | 'flag'
export interface TextSpan {
  from: number
  to: number
  kind: SpanKind
}

const INLINE =
  /(https?:\/\/[^\s<>"')\]]*[^\s<>"')\].,;:!?]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|((?:R\$|US\$|€)\s?\d[\d.,]*\d|(?:R\$|US\$|€)\s?\d)|((?<![\w./-])(?:0?[1-9]|[12]\d|3[01])\/(?:0?[1-9]|1[0-2])(?:\/\d{2,4})?\b(?!\/)|\b\d{4}-\d{2}-\d{2}\b|\b(?:[01]?\d|2[0-3])(?:h(?:[0-5]\d)?|:[0-5]\d)\b)|(\(\d{2}\)\s?\d{4,5}-?\d{4}\b)/g

/** Os trechos coloridos de uma linha comum ou de comando. */
export function lineSpans(line: string, kind: LineKind): TextSpan[] {
  const out: TextSpan[] = []
  if (kind === 'command') {
    const bin = /^\s*(?:\$\s+)?([^\s]+)/.exec(line)!
    out.push({ from: bin[0].length - bin[1]!.length, to: bin[0].length, kind: 'bin' })
    for (const m of line.matchAll(/(?<=\s)--?[A-Za-z][\w-]*/g))
      out.push({ from: m.index, to: m.index + m[0].length, kind: 'flag' })
    return out
  }
  if (kind !== 'text') return out
  const list = LIST.exec(line)
  const at = list ? list[0].length : 0
  if (list) out.push({ from: list[1]!.length, to: at, kind: 'marker' })
  const pair = PAIR.exec(line.slice(at).trimStart())
  if (pair) {
    const from = at + (line.slice(at).length - line.slice(at).trimStart().length) + pair[1]!.length
    out.push({ from, to: from + pair[2]!.length, kind: 'name' })
  }
  for (const m of line.matchAll(INLINE)) {
    const kindOf: SpanKind = m[1] ? 'link' : m[2] ? 'money' : m[3] ? 'date' : 'phone'
    out.push({ from: m.index, to: m.index + m[0].length, kind: kindOf })
  }
  return out
}

/** "DECISÕES" → "Decisões", para o índice não gritar. */
const calm = (s: string): string => (upper(s) ? s[0] + s.slice(1).toLocaleLowerCase('pt-BR') : s)

export function textSections(text: string): Section[] {
  const lines = text.split('\n')
  const out: Section[] = []
  lines.forEach((l, i) => {
    const kind = lineKind(l, lines[i - 1], lines[i + 1])
    if (kind === 'title') out.push({ line: i, level: 1, text: calm(l.trim().replace(/:$/, '')) })
  })
  return out
}

// ---------------------------------------------------------------- código

const COMMENT = /^(\s*)(--|#+|\/\/|\/\*+|\*)(?!\/)(\s*)(.*?)\s*(?:\*\/)?$/

/** "-- ======" ou "# -----": uma linha de comentário que é só um traço. */
export const isCodeRule = (line: string): boolean =>
  /^\s*(?:--|#|\/\/|\/?\*+)\s*([-=*_~#])\1{3,}\s*(?:\*\/)?\s*$/.test(line)

export interface CodeTitle {
  /** Onde o título começa na linha, depois do sinal de comentário. */
  from: number
  /** Fim do "BLOCO 0", quando há. */
  tag: number
  text: string
}

/** Títulos entre dois traços de comentário, o jeito comum de separar partes de um script. */
export function codeTitles(lines: string[]): Map<number, CodeTitle> {
  const out = new Map<number, CodeTitle>()
  let open = false
  lines.forEach((line, i) => {
    if (isCodeRule(line)) {
      open = !open
      return
    }
    const m = COMMENT.exec(line)
    if (!m) {
      open = false
      return
    }
    if (!open || !isCodeRule(lines[i - 1] ?? '') || !m[4]) return
    const from = m[1]!.length + m[2]!.length + m[3]!.length
    const tag = /^\p{Lu}[\p{L}]*\s+\d+(?=\s*[-–:.])/u.exec(m[4]!)
    out.set(i, { from, tag: from + (tag?.[0].length ?? 0), text: m[4]! })
  })
  return out
}

/** O marcador de uma lista dentro de um comentário ("--   * item"), ou -1. */
export function commentBullet(line: string): number {
  const m = /^(\s*(?:--|#|\/\/|\*)\s+)[*-](?=\s+\S)/.exec(line)
  return m ? m[1]!.length : -1
}

export function codeSections(text: string): Section[] {
  return [...codeTitles(text.split('\n'))].map(([line, t]) => ({
    line,
    level: 1,
    // "BLOCO 0 - Parâmetros. Único lugar para mexer." → "Parâmetros"
    text: calm(
      t.text
        .slice(t.tag - t.from)
        .replace(/^\s*[-–:.]\s*/, '')
        .split(/\.\s/)[0]!
        .replace(/[.:]$/, ''),
    ),
  }))
}
