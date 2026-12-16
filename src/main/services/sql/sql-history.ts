import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { HISTORY_LIMIT, scrubSql, type SqlHistoryEntry } from '../../../shared/sql'
import { redactSecrets } from '../../../shared/redact'

export type NewHistoryEntry = Omit<SqlHistoryEntry, 'id' | 'at'> & { at?: number }

export interface HistoryFilter {
  connId?: string | null
  who?: SqlHistoryEntry['who'] | null
  kinds?: SqlHistoryEntry['kind'][] | null
  query?: string | null
  limit?: number
}

const FILE = 'sql-history.jsonl'

/**
 * Histórico local do cliente SQL: o que você e o agente rodaram, sem os
 * resultados. Um arquivo de linhas JSON na pasta de dados do app, só neste
 * computador. Mudanças de situação (prévia → confirmada) entram como linhas
 * de correção, então gravar é sempre acrescentar no fim.
 */
export class SqlHistory {
  private entries: SqlHistoryEntry[] | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private seq = 0

  constructor(private readonly dir: () => string) {}

  private file = (): string => path.join(this.dir(), FILE)

  private async load(): Promise<SqlHistoryEntry[]> {
    if (this.entries) return this.entries
    const byId = new Map<string, SqlHistoryEntry>()
    try {
      const text = await readFile(this.file(), 'utf8')
      for (const line of text.split('\n')) {
        if (!line.trim()) continue
        try {
          const rec = JSON.parse(line) as { t: 'e' | 'p'; id: string } & Partial<SqlHistoryEntry>
          if (rec.t === 'e') byId.set(rec.id, { ...(rec as SqlHistoryEntry) })
          else if (rec.t === 'p' && byId.has(rec.id)) Object.assign(byId.get(rec.id)!, rec)
        } catch {
          // linha cortada (app fechou no meio): ignora
        }
      }
    } catch {
      // ainda não existe
    }
    this.entries = [...byId.values()].map((e) => {
      const { t: _t, ...rest } = e as SqlHistoryEntry & { t?: string }
      return rest
    })
    return this.entries
  }

  private write<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task)
    this.queue = next.catch(() => undefined)
    return next
  }

  private clean(e: NewHistoryEntry): NewHistoryEntry {
    const sql = e.sql ? redactSecrets(scrubSql(e.sql)).text : null
    const note = e.note ? redactSecrets(e.note.slice(0, 600)).text : null
    const error = e.error ? redactSecrets(e.error.slice(0, 600)).text : null
    return { ...e, sql, note, error }
  }

  add(input: NewHistoryEntry): Promise<SqlHistoryEntry> {
    return this.write(async () => {
      const list = await this.load()
      const entry: SqlHistoryEntry = {
        ...this.clean(input),
        id: `h${Date.now().toString(36)}${(this.seq++).toString(36)}`,
        at: input.at ?? Date.now(),
      }
      list.push(entry)
      await mkdir(this.dir(), { recursive: true })
      await appendFile(this.file(), JSON.stringify({ t: 'e', ...entry }) + '\n', 'utf8')
      if (list.length > HISTORY_LIMIT * 1.2) await this.compact(list)
      return entry
    })
  }

  update(
    id: string,
    change: Partial<Pick<SqlHistoryEntry, 'outcome' | 'rows' | 'ms' | 'error' | 'note'>>,
  ): Promise<void> {
    return this.write(async () => {
      const list = await this.load()
      const entry = list.find((e) => e.id === id)
      if (!entry) return
      const clean = {
        ...change,
        ...(change.error ? { error: redactSecrets(change.error.slice(0, 600)).text } : {}),
      }
      Object.assign(entry, clean)
      await appendFile(this.file(), JSON.stringify({ t: 'p', id, ...clean }) + '\n', 'utf8')
    })
  }

  private async compact(list: SqlHistoryEntry[]): Promise<void> {
    const keep = list.slice(-HISTORY_LIMIT)
    this.entries = keep
    const tmp = this.file() + '.tmp'
    await writeFile(tmp, keep.map((e) => JSON.stringify({ t: 'e', ...e })).join('\n') + '\n', 'utf8')
    await rename(tmp, this.file())
  }

  async list(filter: HistoryFilter = {}): Promise<SqlHistoryEntry[]> {
    await this.queue
    const list = await this.load()
    const q = filter.query?.trim().toLowerCase()
    const out: SqlHistoryEntry[] = []
    for (let i = list.length - 1; i >= 0 && out.length < (filter.limit ?? 500); i--) {
      const e = list[i]
      if (filter.connId && e.connId !== filter.connId) continue
      if (filter.who && e.who !== filter.who) continue
      if (filter.kinds?.length && !filter.kinds.includes(e.kind)) continue
      if (
        q &&
        !`${e.sql ?? ''} ${e.note ?? ''} ${e.connLabel} ${e.database} ${e.error ?? ''}`
          .toLowerCase()
          .includes(q)
      )
        continue
      out.push(e)
    }
    return out
  }

  clear(): Promise<void> {
    return this.write(async () => {
      this.entries = []
      await mkdir(this.dir(), { recursive: true })
      await writeFile(this.file(), '', 'utf8')
    })
  }
}
