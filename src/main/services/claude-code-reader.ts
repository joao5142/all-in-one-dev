import { createReadStream, promises as fs } from 'node:fs'
import path from 'node:path'
import { createInterface } from 'node:readline'
import { isValidDate } from '../../shared/hours'
import { AssistantSandbox } from './assistant-sandbox'

export interface SessionInfo {
  /** Caminho relativo à pasta de sessões: "<projeto>/<sessão>.jsonl". */
  file: string
  /** Pasta em que a sessão rodou (o repositório). */
  cwd: string
  started: string
  lastChange: string
  firstRequest: string
  sizeKb: number
}

interface Line {
  type?: string
  timestamp?: string
  cwd?: string
  isMeta?: boolean
  isSidechain?: boolean
  message?: { content?: unknown }
}

const HEAD_BYTES = 96 * 1024
const MAX_SESSIONS = 200
const MAX_SESSION_BYTES = 80 * 1024 * 1024
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])

const parse = (text: string): Line | null => {
  try {
    return JSON.parse(text) as Line
  } catch {
    return null
  }
}

/** Texto digitado (usuário) ou escrito (assistente) numa linha, sem resultados de ferramentas. */
function textOf(line: Line): string {
  const content = line.message?.content
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .flatMap((part: { type?: string; text?: unknown }) =>
      part?.type === 'text' && typeof part.text === 'string' ? part.text : [],
    )
    .join('\n')
}

const isNoise = (text: string): boolean =>
  !text.trim() || /^<(command-|local-command|system-reminder)/.test(text.trim())
const day = (iso: string | undefined): string => (iso ?? '').slice(0, 10)
/** Dia no fuso do computador (o Claude Code grava em UTC; 22h em São Paulo já é o dia seguinte em UTC). */
const localDayOf = (iso: string | undefined): string => {
  const d = iso ? new Date(iso) : null
  if (!d || Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * Lê o histórico de sessões do Claude Code (`~/.claude/projects/<projeto>/<sessão>.jsonl`),
 * somente leitura, para o assistente montar o relatório do mês a partir do que
 * foi pedido e feito em cada sessão.
 *
 * As sessões são arquivos grandes: aqui elas viram um resumo (pedidos, respostas
 * em texto e arquivos editados), sem a saída das ferramentas. O formato é o do
 * Claude Code e pode mudar; linhas que não forem reconhecidas são ignoradas.
 */
export class ClaudeCodeReader {
  private readonly box: AssistantSandbox

  constructor(private readonly dir: string) {
    this.box = new AssistantSandbox({
      getRoot: () => dir,
      getDeny: () => [],
      trash: () => Promise.reject(new Error('somente leitura')),
      readOnly: true,
    })
  }

  private async head(abs: string): Promise<Line[]> {
    const handle = await fs.open(abs, 'r')
    try {
      const buffer = Buffer.alloc(HEAD_BYTES)
      const { bytesRead } = await handle.read(buffer, 0, HEAD_BYTES, 0)
      const lines = buffer.subarray(0, bytesRead).toString('utf8').split('\n')
      if (bytesRead === HEAD_BYTES) lines.pop() // última linha pode estar cortada
      return lines.flatMap((l) => parse(l) ?? [])
    } finally {
      await handle.close()
    }
  }

  /** Sessões alteradas no período, da mais nova para a mais antiga. */
  async listSessions(options: { since: unknown; until: unknown; project?: unknown }): Promise<{
    sessions: SessionInfo[]
    more: boolean
  }> {
    const { since, until, project } = options
    if (!isValidDate(since) || !isValidDate(until)) throw new Error('Informe as datas no formato AAAA-MM-DD.')
    const wanted = typeof project === 'string' ? project.trim().toLowerCase() : ''
    const found: Array<{ file: string; abs: string; mtime: Date; size: number }> = []
    for (const folder of await fs.readdir(this.dir, { withFileTypes: true }).catch(() => [])) {
      if (!folder.isDirectory()) continue
      const folderAbs = path.join(this.dir, folder.name)
      for (const name of await fs.readdir(folderAbs).catch(() => [])) {
        if (!name.endsWith('.jsonl')) continue
        const abs = path.join(folderAbs, name)
        const stat = await fs.stat(abs).catch(() => null)
        if (!stat?.isFile()) continue
        const changed = stat.mtime.toISOString().slice(0, 10)
        if (changed < since) continue
        found.push({ file: `${folder.name}/${name}`, abs, mtime: stat.mtime, size: stat.size })
      }
    }
    found.sort((a, b) => b.mtime.getTime() - a.mtime.getTime())

    const sessions: SessionInfo[] = []
    for (const item of found) {
      const lines = await this.head(item.abs).catch(() => [])
      const started = day(lines.find((l) => l.timestamp)?.timestamp) || item.mtime.toISOString().slice(0, 10)
      if (started > until) continue
      const cwd = lines.find((l) => typeof l.cwd === 'string')?.cwd ?? ''
      if (wanted && !cwd.toLowerCase().includes(wanted) && !item.file.toLowerCase().includes(wanted)) continue
      const first = lines.find((l) => l.type === 'user' && !l.isMeta && !l.isSidechain && !isNoise(textOf(l)))
      sessions.push({
        file: item.file,
        cwd,
        started,
        lastChange: item.mtime.toISOString().slice(0, 10),
        firstRequest: first ? textOf(first).trim().slice(0, 240) : '',
        sizeKb: Math.round(item.size / 1024),
      })
      if (sessions.length > MAX_SESSIONS) break
    }
    return { sessions: sessions.slice(0, MAX_SESSIONS), more: sessions.length > MAX_SESSIONS }
  }

  /**
   * Pedidos feitos ao Claude Code no período, agrupados pelo dia em que foram
   * feitos (uma sessão longa entra em vários dias). `insideAny` limita às sessões
   * que rodaram dentro dessas pastas; `nameHint`, às que têm esse trecho no caminho.
   */
  async requestsByDay(options: {
    since: unknown
    until: unknown
    insideAny?: string[]
    nameHint?: string
    perDay?: number
  }): Promise<{ days: Record<string, Array<{ pasta: string; pedido: string }>>; sessions: number }> {
    const { since, until } = options
    if (!isValidDate(since) || !isValidDate(until)) throw new Error('Informe as datas no formato AAAA-MM-DD.')
    const perDay = options.perDay ?? 12
    const norm = (p: string): string => path.resolve(p).toLowerCase()
    const roots = (options.insideAny ?? []).map(norm)
    const hint = options.nameHint?.trim().toLowerCase() ?? ''
    const matches = (cwd: string, file: string): boolean => {
      if (roots.length > 0) {
        const c = norm(cwd || '.')
        return cwd !== '' && roots.some((r) => c === r || c.startsWith(r + path.sep))
      }
      return !hint || cwd.toLowerCase().includes(hint) || file.toLowerCase().includes(hint)
    }

    const days: Record<string, Array<{ pasta: string; pedido: string }>> = {}
    let sessions = 0
    for (const folder of await fs.readdir(this.dir, { withFileTypes: true }).catch(() => [])) {
      if (!folder.isDirectory()) continue
      const folderAbs = path.join(this.dir, folder.name)
      for (const name of await fs.readdir(folderAbs).catch(() => [])) {
        if (!name.endsWith('.jsonl')) continue
        const abs = path.join(folderAbs, name)
        const stat = await fs.stat(abs).catch(() => null)
        if (!stat?.isFile() || stat.size > MAX_SESSION_BYTES) continue
        if (stat.mtime.toISOString().slice(0, 10) < since) continue
        const head = await this.head(abs).catch(() => [])
        const cwd = head.find((l) => typeof l.cwd === 'string')?.cwd ?? ''
        if (!matches(cwd, `${folder.name}/${name}`)) continue
        const pasta = path.basename(cwd) || folder.name
        let counted = false
        const reader = createInterface({ input: createReadStream(abs, 'utf8'), crlfDelay: Infinity })
        for await (const raw of reader) {
          if (!raw.includes('"user"')) continue
          const line = parse(raw)
          if (!line || line.type !== 'user' || line.isMeta || line.isSidechain) continue
          const text = textOf(line).trim()
          if (isNoise(text)) continue
          const d = localDayOf(line.timestamp)
          if (!d || d < since || d > until) continue
          const list = (days[d] ??= [])
          if (list.length < perDay) list.push({ pasta, pedido: text.replace(/\s+/g, ' ').slice(0, 220) })
          counted = true
        }
        if (counted) sessions++
      }
    }
    return { days, sessions }
  }

  /** Resumo de uma sessão: o que foi pedido, o que o Claude respondeu em texto e os arquivos editados. */
  async readSession(
    file: unknown,
    options: { requestsOnly?: boolean; maxChars?: number } = {},
  ): Promise<{ file: string; cwd: string; transcript: string; editedFiles: string[]; truncated: boolean }> {
    const { abs, rel, size } = await this.box.locateFile(file)
    if (!rel.endsWith('.jsonl'))
      throw new Error('Informe um arquivo de sessão (.jsonl) vindo de claude_code_sessoes.')
    if (size > MAX_SESSION_BYTES) throw new Error('Sessão grande demais para ler.')
    const maxChars = options.maxChars ?? 40_000
    const parts: string[] = []
    const edited = new Set<string>()
    let cwd = ''
    let used = 0
    let truncated = false

    const reader = createInterface({ input: createReadStream(abs, 'utf8'), crlfDelay: Infinity })
    for await (const raw of reader) {
      const line = parse(raw)
      if (!line || line.isMeta || line.isSidechain) continue
      if (!cwd && typeof line.cwd === 'string') cwd = line.cwd
      if (line.type === 'assistant' && Array.isArray(line.message?.content)) {
        for (const part of line.message.content as Array<{
          type?: string
          name?: string
          input?: { file_path?: unknown }
        }>) {
          if (
            part?.type === 'tool_use' &&
            EDIT_TOOLS.has(part.name ?? '') &&
            typeof part.input?.file_path === 'string'
          ) {
            edited.add(part.input.file_path)
          }
        }
      }
      if (line.type !== 'user' && line.type !== 'assistant') continue
      if (line.type === 'assistant' && options.requestsOnly) continue
      const text = textOf(line).trim()
      if (isNoise(text)) continue
      if (used >= maxChars) {
        truncated = true
        continue // segue lendo só para completar a lista de arquivos editados
      }
      const who = line.type === 'user' ? 'Pedido' : 'Claude'
      const entry = `[${(line.timestamp ?? '').slice(0, 16).replace('T', ' ')}] ${who}: ${text.slice(0, line.type === 'user' ? 2000 : 800)}`
      parts.push(entry)
      used += entry.length
    }
    return {
      file: rel,
      cwd,
      transcript: parts.join('\n\n'),
      editedFiles: [...edited].slice(0, 200),
      truncated,
    }
  }
}
