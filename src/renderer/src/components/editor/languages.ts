import { HighlightStyle, LanguageDescription, LanguageSupport, StreamLanguage, type StreamParser } from '@codemirror/language' // prettier-ignore
import type { Extension } from '@codemirror/state'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { javascript } from '@codemirror/lang-javascript'
import { json } from '@codemirror/lang-json'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { MySQL, PostgreSQL, SQLite, sql } from '@codemirror/lang-sql'
import { xml } from '@codemirror/lang-xml'
import { yaml } from '@codemirror/lang-yaml'
import { tags as t } from '@lezer/highlight'
import { detectLanguage } from '@/lib/langkit/langkit'

/**
 * Linguagens do editor (CodeMirror 6). Cada uma tem um analisador de verdade,
 * que destaca só o que está na tela: arquivos enormes abrem rápido.
 */

// ---------------------------------------------------------------- shell
const SHELL_KEYWORDS = new Set(
  'if then else elif fi for while until do done case esac in function return export local set unset sudo'.split(
    ' ',
  ),
)

/** Comandos de terminal: o comando em destaque, opções, variáveis, textos e comentários. */
const shellLanguage = StreamLanguage.define<{ atStart: boolean }>({
  name: 'shell',
  startState: () => ({ atStart: true }),
  token(stream, state) {
    if (stream.sol()) state.atStart = true
    if (stream.eatSpace()) return null
    if (stream.match(/^#.*/) || stream.match(/^REM\b.*/i)) return 'comment'
    if (stream.match(/^"(?:[^"\\]|\\.)*"?/) || stream.match(/^'[^']*'?/)) {
      state.atStart = false
      return 'string'
    }
    if (stream.match(/^\$\{[^}]*\}?/) || stream.match(/^\$[\w@*#?$!-]+/) || stream.match(/^%[\w]+%/))
      return 'variableName.special'
    if (stream.match(/^(?:&&|\|\||[|;&])/)) {
      state.atStart = true
      return 'operator'
    }
    if (stream.match(/^\\$/)) return 'operator'
    if (stream.match(/^--?[\w-]+(?:=)?/)) return 'attributeName'
    if (stream.match(/^https?:\/\/\S+/)) return 'link'
    if (stream.match(/^\d+(?:[.:]\d+)*\b/)) return 'number'
    const word = stream.match(/^[\w./:@~+-]+/) as RegExpMatchArray | null
    if (word) {
      const w = word[0]
      if (SHELL_KEYWORDS.has(w)) return 'keyword'
      if (state.atStart) {
        state.atStart = false
        return 'function'
      }
      return null
    }
    stream.next()
    return null
  },
  languageData: { commentTokens: { line: '#' } },
  tokenTable: { function: t.function(t.variableName), 'variableName.special': t.special(t.variableName) },
})

// --------------------------------------------------------------- mermaid
const MERMAID_HEAD =
  /^(?:sequenceDiagram|flowchart|graph|classDiagram|stateDiagram(?:-v2)?|erDiagram|gantt|mindmap|journey|pie|timeline|gitGraph|quadrantChart|C4Context|block-beta|architecture-beta|requirementDiagram|sankey-beta|xychart-beta)\b/
const MERMAID_KW =
  /^(?:participant|actor|as|alt|else|opt|loop|par|and|critical|break|end|rect|box|Note|note|over|left of|right of|activate|deactivate|autonumber|title|section|dateFormat|axisFormat|class|state|direction|subgraph|click|style|classDef|linkStyle|root|create|destroy|TD|TB|LR|RL|BT)\b/

const mermaidLanguage = StreamLanguage.define<{ afterColon: boolean }>({
  name: 'mermaid',
  startState: () => ({ afterColon: false }),
  token(stream, state) {
    if (stream.sol()) state.afterColon = false
    if (state.afterColon) {
      stream.skipToEnd()
      return 'string'
    }
    if (stream.eatSpace()) return null
    if (stream.match(/^%%.*/)) return 'comment'
    if (stream.sol() || stream.string.slice(0, stream.pos).trim() === '') {
      if (stream.match(MERMAID_HEAD)) return 'keyword'
    }
    if (stream.match(MERMAID_KW)) return 'keyword'
    if (stream.match(/^"[^"]*"?/)) return 'string'
    if (stream.match(/^(?:<<)?[-=.ox<>|*}{]*(?:-{2,}|={2,}|-\.+-|->>?|-[x)]|\.\.>?)[-=.ox<>|*}{]*/))
      return 'operator'
    if (stream.match(/^:/)) {
      state.afterColon = true
      return 'punctuation'
    }
    if (stream.match(/^[[({][^\])}\n]*[\])}]/)) return 'string'
    if (stream.match(/^\d+/)) return 'number'
    stream.next()
    return null
  },
  languageData: { commentTokens: { line: '%%' } },
})

// ------------------------------------------------------------------ http
/** Arquivos .http: `### título`, `MÉTODO endereço`, cabeçalhos, linha vazia e corpo. */
const httpLanguage = StreamLanguage.define<{ part: 'start' | 'headers' | 'body' }>({
  name: 'http',
  startState: () => ({ part: 'start' }),
  token(stream, state) {
    if (stream.sol()) {
      if (stream.match(/^###.*/)) {
        state.part = 'start'
        return 'heading'
      }
      if (state.part !== 'body' && stream.match(/^\s*(#|\/\/).*/)) return 'comment'
      if (state.part === 'headers' && stream.match(/^\s*$/)) {
        state.part = 'body'
        return null
      }
      if (state.part === 'start' && stream.match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/i)) {
        state.part = 'headers'
        return 'keyword'
      }
      if (state.part === 'start' && stream.match(/^\s*$/)) return null
      if (state.part === 'start') state.part = 'headers'
      else if (state.part === 'headers' && stream.match(/^[^:\s]+(?=\s*:)/)) return 'propertyName'
    }
    if (stream.match(/^\{\{\s*[\w.-]+\s*\}\}/)) return 'variableName.special'
    if (state.part === 'body') {
      if (stream.match(/^"(?:[^"\\]|\\.)*"(?=\s*:)/)) return 'propertyName'
      if (stream.match(/^"(?:[^"\\{]|\\.)*"/)) return 'string'
      if (stream.match(/^-?\d+(\.\d+)?\b/)) return 'number'
      if (stream.match(/^(true|false|null)\b/)) return 'atom'
    }
    stream.next()
    return null
  },
  languageData: { commentTokens: { line: '#' } },
  tokenTable: { 'variableName.special': t.special(t.variableName) },
})

// ------------------------------------------------------------- registro
const shell = () => new LanguageSupport(shellLanguage)
const mermaid = () => new LanguageSupport(mermaidLanguage)

const FENCE_LANGS: Record<string, () => LanguageSupport> = {
  json: json,
  sql: () => sql({ dialect: MySQL }),
  js: javascript,
  javascript: javascript,
  ts: () => javascript({ typescript: true }),
  typescript: () => javascript({ typescript: true }),
  html: html,
  xml: xml,
  css: css,
  yaml: yaml,
  yml: yaml,
  sh: shell,
  bash: shell,
  shell: shell,
  cmd: shell,
  bat: shell,
  zsh: shell,
  terminal: shell,
  console: shell,
  jsx: () => javascript({ jsx: true }),
  tsx: () => javascript({ jsx: true, typescript: true }),
  jsonc: json,
  json5: json,
  mysql: () => sql({ dialect: MySQL }),
  postgres: () => sql({ dialect: PostgreSQL }),
  sqlite: () => sql({ dialect: SQLite }),
  mermaid,
}

/** Outras linguagens dos blocos, carregadas só quando uma nota usa. */
const LEGACY: Array<[string[], () => Promise<StreamParser<unknown>>]> = [
  [['python', 'py'], () => import('@codemirror/legacy-modes/mode/python').then((m) => m.python)],
  [['java'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.java)],
  [['kotlin', 'kt'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.kotlin)],
  [['csharp', 'cs', 'c#'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.csharp)],
  [['c', 'h'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.c)],
  [['cpp', 'c++'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.cpp)],
  [['dart'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.dart)],
  // Não há um analisador próprio: o de Java pega textos, comentários, números e palavras-chave.
  [['php'], () => import('@codemirror/legacy-modes/mode/clike').then((m) => m.java)],
  [['go'], () => import('@codemirror/legacy-modes/mode/go').then((m) => m.go)],
  [['rust', 'rs'], () => import('@codemirror/legacy-modes/mode/rust').then((m) => m.rust)],
  [['ruby', 'rb'], () => import('@codemirror/legacy-modes/mode/ruby').then((m) => m.ruby)],
  [['swift'], () => import('@codemirror/legacy-modes/mode/swift').then((m) => m.swift)],
  [['groovy', 'gradle'], () => import('@codemirror/legacy-modes/mode/groovy').then((m) => m.groovy)],
  [['toml'], () => import('@codemirror/legacy-modes/mode/toml').then((m) => m.toml)],
  [['env', 'ini', 'properties', 'dotenv'], () => import('@codemirror/legacy-modes/mode/properties').then((m) => m.properties)], // prettier-ignore
  [['dockerfile', 'docker'], () => import('@codemirror/legacy-modes/mode/dockerfile').then((m) => m.dockerFile)], // prettier-ignore
  [['powershell', 'ps1', 'ps'], () => import('@codemirror/legacy-modes/mode/powershell').then((m) => m.powerShell)], // prettier-ignore
  [['nginx'], () => import('@codemirror/legacy-modes/mode/nginx').then((m) => m.nginx)],
  [['diff', 'patch'], () => import('@codemirror/legacy-modes/mode/diff').then((m) => m.diff)],
]

/** Linguagem dos blocos ```lang dentro do Markdown. */
export const codeLanguages = [
  ...Object.entries(FENCE_LANGS).map(([name, load]) =>
    LanguageDescription.of({ name, alias: [name], load: async () => load() }),
  ),
  ...LEGACY.map(([alias, load]) =>
    LanguageDescription.of({
      name: alias[0]!,
      alias,
      load: async () => new LanguageSupport(StreamLanguage.define(await load())),
    }),
  ),
]

/** SQL com o dialeto do banco e o autocomplete das tabelas e colunas. */
export function sqlExtension(
  dialect: 'mysql' | 'postgres' | 'sqlite',
  schema?: Record<string, string[]>,
): Extension {
  return sql({
    dialect: dialect === 'postgres' ? PostgreSQL : dialect === 'sqlite' ? SQLite : MySQL,
    schema,
    upperCaseKeywords: true,
  })
}

/** Extensão do CodeMirror para um id de linguagem do app ("json", "sql", "shell"…). */
export function languageExtension(lang: string): Extension {
  switch (lang) {
    case 'json':
      return json()
    case 'sql':
      return sql({ dialect: MySQL })
    case 'javascript':
      return javascript()
    case 'typescript':
      return javascript({ typescript: true })
    case 'html':
      return html()
    case 'xml':
      return xml()
    case 'css':
      return css()
    case 'yaml':
      return yaml()
    case 'markdown':
      return markdown({ base: markdownLanguage, codeLanguages })
    case 'shell':
      return shellLanguage
    case 'mermaid':
      return mermaidLanguage
    case 'http':
      return httpLanguage
    default:
      return []
  }
}

const COMMAND_LINE =
  /^\s*(?:\$\s+)?(?:docker|git|npm|npx|yarn|pnpm|node|kubectl|aws|gcloud|az|terraform|curl|wget|cd|ls|cp|mv|rm|mkdir|chmod|sudo|apt|brew|ssh|scp|psql|mysql|python|pip|php|composer|dotnet|go|cargo|trivy|dos2unix|find|grep|cat|echo|export|claude|gh|Get-\w+|Set-\w+|Test-\w+|New-\w+)\b/

/**
 * Linguagem de um arquivo de texto pelo conteúdo: JSON, SQL, YAML… pelo
 * detector do Código; comandos de terminal viram "shell"; prosa fica sem cor.
 */
export function guessTextLanguage(text: string, minCommands = 2): string {
  const detected = detectLanguage(text) as string
  if (detected !== 'text') return detected
  const lines = text.split('\n').filter((l) => l.trim())
  if (lines.length === 0) return 'text'
  const commands = lines.filter((l) => COMMAND_LINE.test(l) || /\s--?[a-z][\w-]*/.test(l)).length
  return commands >= Math.max(minCommands, lines.length * 0.25) ? 'shell' : 'text'
}

/** Cores de código, tiradas das variáveis do tema (mudam com Papel, Grafite, Meia-noite). */
const CODE_COLORS = [
  { tag: [t.keyword, t.modifier, t.controlKeyword, t.operatorKeyword], color: 'rgb(var(--syn-keyword))' },
  { tag: [t.propertyName, t.definition(t.propertyName)], color: 'rgb(var(--syn-key))' },
  { tag: [t.string, t.special(t.string), t.regexp, t.character], color: 'rgb(var(--syn-string))' },
  { tag: [t.number, t.integer, t.float], color: 'rgb(var(--syn-number))' },
  { tag: [t.bool, t.null, t.atom], color: 'rgb(var(--syn-null))' },
  {
    tag: [t.comment, t.lineComment, t.blockComment, t.docComment],
    color: 'rgb(var(--syn-comment))',
    fontStyle: 'italic',
  },
  { tag: [t.tagName, t.typeName, t.className, t.namespace], color: 'rgb(var(--syn-tag))' },
  { tag: [t.attributeName, t.special(t.variableName)], color: 'rgb(var(--syn-attr))' },
  {
    tag: [t.function(t.variableName), t.function(t.propertyName), t.standard(t.variableName)],
    color: 'rgb(var(--syn-key))',
  },
  { tag: [t.operator, t.punctuation, t.bracket, t.separator], color: 'rgb(var(--ink-muted))' },
]

/** Só o código dos blocos: no Live Preview, o texto da nota tem o estilo dele. */
export const fenceHighlight = HighlightStyle.define(CODE_COLORS)

export const codeHighlight = HighlightStyle.define([
  ...CODE_COLORS,
  { tag: [t.meta, t.processingInstruction, t.documentMeta], color: 'rgb(var(--syn-comment))' },
  { tag: t.heading, fontWeight: '700', color: 'rgb(var(--syn-keyword))' },
  { tag: t.heading1, fontWeight: '700', color: 'rgb(var(--syn-keyword))' },
  { tag: [t.link, t.url], color: 'rgb(var(--syn-tag))', textDecoration: 'underline' },
  { tag: t.strong, fontWeight: '700' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.strikethrough, textDecoration: 'line-through' },
  { tag: t.quote, color: 'rgb(var(--ink-muted))', fontStyle: 'italic' },
  { tag: t.list, color: 'rgb(var(--syn-number))' },
  { tag: t.monospace, color: 'rgb(var(--syn-string))' },
  { tag: t.invalid, color: 'rgb(var(--danger))' },
])

/**
 * Código dentro de uma nota: as mesmas cores, com os comandos em negrito e os comentários em pé,
 * que ali costumam ser texto para ler.
 */
export const noteHighlight = HighlightStyle.define([
  ...CODE_COLORS.map((c) =>
    'fontStyle' in c
      ? { tag: c.tag, color: 'rgb(var(--ink-muted))' }
      : c === CODE_COLORS[0]
        ? { ...c, fontWeight: '600' }
        : c,
  ),
  { tag: t.special(t.name), color: 'rgb(var(--syn-attr))' },
  { tag: [t.meta, t.processingInstruction, t.documentMeta], color: 'rgb(var(--ink-faint))' },
  { tag: t.heading, fontWeight: '600', color: 'rgb(var(--hue))' },
  { tag: [t.link, t.url], color: 'rgb(var(--syn-tag))' },
  { tag: t.strong, fontWeight: '600' },
  { tag: t.emphasis, fontStyle: 'italic' },
  { tag: t.list, color: 'rgb(var(--hue))' },
  { tag: t.monospace, color: 'rgb(var(--syn-attr))' },
])

/** Linguagem de uma nota: pelo id do app ("sql") ou pela extensão do arquivo ("py", "cs"). */
export async function loadNoteLanguage(name: string): Promise<Extension> {
  if (name === 'markdown') return languageExtension(name)
  const found = LanguageDescription.matchLanguageName(codeLanguages, name, false)
  return found ? (found.support ?? found.load()) : []
}
