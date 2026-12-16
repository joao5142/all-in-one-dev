/**
 * Docs: documentos técnicos (ADR, RFC, postmortem…) guardados como Markdown
 * dentro de `Docs/`. Os dados do documento ficam no cabeçalho do arquivo:
 *
 *   ---
 *   tipo: ADR
 *   status: Approved
 *   autor: João
 *   criado: 2026-12-10
 *   tags: [fila, sqs]
 *   ---
 *   # ADR-007: Fila SQS…
 *
 * O título é o nome do arquivo e a pasta é a pasta em disco. Linhas do
 * cabeçalho que o app não conhece são preservadas ao salvar.
 */
import { normalizeTags } from './frontmatter'

export const DOC_STATUSES = ['Draft', 'Review', 'Approved', 'Rejected', 'Deprecated'] as const
export type DocStatus = (typeof DOC_STATUSES)[number]

export const STATUS_LABEL: Record<DocStatus, string> = {
  Draft: 'Rascunho',
  Review: 'Em revisão',
  Approved: 'Aprovado',
  Rejected: 'Rejeitado',
  Deprecated: 'Descontinuado',
}

/** Pasta (dentro de Docs/) com os modelos do próprio usuário: cada .md vira um tipo. */
export const TEMPLATES_FOLDER = 'Modelos'
/** Pasta de imagens ao lado dos documentos. */
export const ATTACHMENTS_FOLDER = 'anexos'
/** Prefixo do tipo de um documento criado a partir de um modelo do usuário. */
export const CUSTOM_PREFIX = 'CUSTOM:'

export interface DocMeta {
  /** Id do tipo (ADR, RFC…) ou `CUSTOM:<nome do modelo>`. Vazio = documento livre. */
  type: string
  status: DocStatus
  author: string
  /** Data de criação, AAAA-MM-DD. */
  created: string
  tags: string[]
  description: string
  /** Linhas do cabeçalho que não são do app (preservadas). */
  extra: string[]
}

export interface ParsedDoc {
  meta: DocMeta
  body: string
}

const FM = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/
const unquote = (v: string): string => v.trim().replace(/^(["'])(.*)\1$/, '$2')

export function isDocStatus(value: unknown): value is DocStatus {
  return typeof value === 'string' && (DOC_STATUSES as readonly string[]).includes(value)
}

export function emptyMeta(): DocMeta {
  return { type: '', status: 'Draft', author: '', created: '', tags: [], description: '', extra: [] }
}

export function parseDoc(text: string): ParsedDoc {
  const meta = emptyMeta()
  const m = FM.exec(text)
  if (!m) return { meta, body: text }
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-zÀ-ÿ_-]+)\s*:\s*(.*)$/.exec(line)
    const key = kv?.[1].toLowerCase()
    const value = kv ? unquote(kv[2]) : ''
    if (key === 'tipo') meta.type = value
    else if (key === 'status') meta.status = isDocStatus(value) ? value : 'Draft'
    else if (key === 'autor') meta.author = value
    else if (key === 'criado') meta.created = value
    else if (key === 'descricao') meta.description = value
    else if (key === 'tags') meta.tags = normalizeTags(value.replace(/^\[/, '').replace(/\]$/, '').split(','))
    else if (line.trim() !== '') meta.extra.push(line)
  }
  return { meta, body: text.slice(m[0].length) }
}

const oneLine = (v: string): string => v.replace(/\s*\r?\n\s*/g, ' ').trim()

export function serializeDoc(meta: DocMeta, body: string): string {
  const lines: string[] = []
  if (meta.type) lines.push(`tipo: ${oneLine(meta.type)}`)
  lines.push(`status: ${meta.status}`)
  if (meta.author) lines.push(`autor: ${oneLine(meta.author)}`)
  if (meta.created) lines.push(`criado: ${oneLine(meta.created)}`)
  if (meta.tags.length) lines.push(`tags: [${meta.tags.join(', ')}]`)
  if (meta.description) lines.push(`descricao: ${oneLine(meta.description)}`)
  lines.push(...meta.extra)
  return `---\n${lines.join('\n')}\n---\n${body}`
}

/* ---------- Modelos ---------- */

const pad = (n: number): string => String(n).padStart(2, '0')
export const isoDate = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Troca {{title}}, {{author}}, {{date}}, {{datetime}} (e os nomes em português) no modelo. */
export function fillTemplate(template: string, title: string, author: string, now = new Date()): string {
  const date = isoDate(now)
  const values: Record<string, string> = {
    title: title || 'Sem título',
    titulo: title || 'Sem título',
    author: author || '@voce',
    autor: author || '@voce',
    date,
    data: date,
    datetime: `${date} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
    datecompact: date.replace(/-/g, ''),
  }
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (all, key: string) => values[key.toLowerCase()] ?? all)
}

/** Corpo de um modelo sem o cabeçalho próprio (alguns modelos antigos traziam um). */
export function templateBody(template: string): string {
  const m = FM.exec(template)
  return (m ? template.slice(m[0].length) : template).replace(/^\s*\n/, '')
}

/* ---------- Estrutura (seções "## …") ---------- */

export interface DocSection {
  /** Título como está escrito. */
  title: string
  /** Título sem numeração, emoji, acento ou caixa: serve para comparar. */
  key: string
  /** Linha do título (0 = primeira linha do corpo). */
  line: number
  /** Linha logo depois da seção. */
  endLine: number
  /** Texto da seção, sem o título. */
  body: string
}

export function sectionKey(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[*_`]/g, '')
    .replace(/^[^A-Za-z0-9]*\d+(\.\d+)*[.)]?\s+/, '')
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .toLowerCase()
}

/** Seções de segundo nível do Markdown, ignorando blocos de código. */
export function sectionsOf(markdown: string): DocSection[] {
  const lines = markdown.split(/\r?\n/)
  const out: DocSection[] = []
  let fence: string | null = null
  const close = (end: number) => {
    const last = out[out.length - 1]
    if (!last) return
    last.endLine = end
    last.body = lines
      .slice(last.line + 1, end)
      .join('\n')
      .trim()
  }
  lines.forEach((line, i) => {
    const f = /^\s*(```|~~~)/.exec(line)
    if (f) {
      if (!fence) fence = f[1]
      else if (f[1] === fence) fence = null
      return
    }
    if (fence) return
    const h = /^##\s+(.+?)\s*#*\s*$/.exec(line)
    if (!h) return
    close(i)
    out.push({ title: h[1], key: sectionKey(h[1]), line: i, endLine: lines.length, body: '' })
  })
  close(lines.length)
  return out
}

export type SectionState = 'filled' | 'empty' | 'missing'

export interface StructureItem {
  title: string
  state: SectionState
  /** Linha do título no documento (se a seção existe). */
  line?: number
}

export interface Structure {
  /** Seções do modelo, na ordem do modelo. */
  items: StructureItem[]
  /** Seções do documento que o modelo não tem. */
  others: StructureItem[]
  filled: number
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Verdadeiro se o texto da seção ainda é o do modelo (só os campos {{…}} mudaram). */
function untouched(templateSection: string, docSection: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
  const pattern = norm(templateSection)
    .split(/\{\{\s*\w+\s*\}\}/)
    .map(escapeRe)
    .join('.*')
  return new RegExp(`^${pattern}$`).test(norm(docSection))
}

/**
 * Compara o documento com o modelo do tipo: cada seção do modelo está
 * preenchida, ainda com o texto do modelo, ou faltando.
 */
export function structureOf(template: string, body: string): Structure {
  const wanted = sectionsOf(templateBody(template))
  const have = sectionsOf(body)
  const used = new Set<number>()
  const items = wanted.map<StructureItem>((w) => {
    const at = have.findIndex((h, i) => !used.has(i) && h.key === w.key)
    if (at < 0) return { title: w.title, state: 'missing' }
    used.add(at)
    const h = have[at]
    const state: SectionState = h.body === '' || untouched(w.body, h.body) ? 'empty' : 'filled'
    return { title: h.title, state, line: h.line }
  })
  const others = have
    .filter((_h, i) => !used.has(i))
    .map<StructureItem>((h) => ({ title: h.title, state: h.body ? 'filled' : 'empty', line: h.line }))
  return { items, others, filled: items.filter((i) => i.state === 'filled').length }
}

/**
 * Insere no documento as seções do modelo que faltam, cada uma depois da
 * seção anterior do modelo que já existe (ou no fim).
 */
export function insertMissingSections(template: string, body: string, title: string, author: string): string {
  const wanted = sectionsOf(fillTemplate(templateBody(template), title, author))
  let lines = body.split(/\r?\n/)
  wanted.forEach((w, index) => {
    const have = sectionsOf(lines.join('\n'))
    if (have.some((h) => h.key === w.key)) return
    const previous = wanted
      .slice(0, index)
      .reverse()
      .map((p) => have.find((h) => h.key === p.key))
      .find((h) => h !== undefined)
    const block = [`## ${w.title}`, '', ...(w.body ? [w.body, ''] : [])]
    if (previous) {
      const before = lines.slice(0, previous.endLine)
      while (before.length && before[before.length - 1].trim() === '') before.pop()
      lines = [...before, '', ...block, ...lines.slice(previous.endLine)]
    } else {
      while (lines.length && lines[lines.length - 1].trim() === '') lines.pop()
      lines = [...lines, '', ...block]
    }
  })
  return lines.join('\n')
}

/* ---------- Imagens ---------- */

/** Caminhos das imagens citadas no Markdown (`![alt](caminho)` e `![[caminho]]`), sem repetir. */
export function imagesIn(markdown: string): string[] {
  const out: string[] = []
  const add = (raw: string) => {
    const target = decodeURI(raw.trim().replace(/^<|>$/g, ''))
    if (target && !/^(https?:|data:)/i.test(target) && !out.includes(target)) out.push(target)
  }
  for (const m of markdown.matchAll(/!\[[^\]]*\]\(\s*(<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\s*\)/g)) add(m[1])
  for (const m of markdown.matchAll(/!\[\[([^\]|\n]+)(?:\|[^\]]*)?\]\]/g)) add(m[1])
  return out
}

/** Alvo de link Markdown: espaços e parênteses precisam de `<…>`. */
export const linkTarget = (path: string): string => (/[\s()]/.test(path) ? `<${path}>` : path)

/* ---------- Documentos do Tech Lead Docs (JSON) ---------- */

export interface LegacyDoc {
  id?: unknown
  type?: unknown
  title?: unknown
  author?: unknown
  description?: unknown
  tags?: unknown
  status?: unknown
  content?: unknown
  createdAt?: unknown
  updatedAt?: unknown
}

const INVALID_FILE = /[<>:"/\\|?*]/g

/** Nome de arquivo seguro a partir do título ("ADR: Fila/SQS?" → "ADR - Fila SQS"). */
export function fileNameFor(title: string): string {
  const clean = title
    .replace(/\s*:\s*/g, ' - ')
    .replace(/(\S)[/\\](\S)/g, '$1-$2')
    .replace(INVALID_FILE, ' ')
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim()
    .slice(0, 120)
    .trim()
  return clean || 'Sem título'
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/**
 * Converte um documento do Tech Lead Docs para o arquivo Markdown do Docs.
 * `attachments` troca cada `attachment://nome` pelo caminho novo da imagem.
 */
export function legacyToMarkdown(
  doc: LegacyDoc,
  attachments: Record<string, string> = {},
): { name: string; content: string } {
  const meta = emptyMeta()
  meta.type = str(doc.type)
  meta.status = isDocStatus(doc.status) ? doc.status : 'Draft'
  meta.author = str(doc.author)
  meta.description = str(doc.description)
  meta.tags = normalizeTags(Array.isArray(doc.tags) ? doc.tags.map(String) : str(doc.tags).split(','))
  const created = new Date(str(doc.createdAt))
  meta.created = Number.isNaN(created.getTime()) ? '' : isoDate(created)
  if (str(doc.id)) meta.extra.push(`id: ${str(doc.id)}`)
  let body = str(doc.content)
  // Nomes mais longos primeiro: "tela.png" não pode casar dentro de "tela.png.bak".
  for (const name of Object.keys(attachments).sort((a, b) => b.length - a.length)) {
    const target = linkTarget(attachments[name])
    for (const spelled of new Set([name, encodeURIComponent(name), encodeURI(name)])) {
      body = body.split(`attachment://${spelled}`).join(target)
    }
  }
  return { name: `${fileNameFor(str(doc.title))}.md`, content: serializeDoc(meta, body) }
}

/* ---------- Contratos com o processo principal ---------- */

/** O que a interface manda para gerar o PDF (o HTML já vem pronto e sanitizado). */
export interface DocPdfInput {
  title: string
  /** Id do tipo, para as cores; e a sigla que aparece no selo da capa. */
  type: string
  typeLabel: string
  status: string
  author: string
  created: string
  /** Data da última alteração (ms). */
  updated: number
  tags: string[]
  html: string
}

export interface LegacyImportResult {
  /** Pasta de onde os documentos foram lidos. */
  source: string
  imported: number
  /** Já estavam no Docs (mesmo id). */
  skipped: number
  images: number
  templates: number
  /** Arquivos que não deu para ler, com o motivo. */
  failed: string[]
}
