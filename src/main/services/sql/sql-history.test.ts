import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SqlHistory, type NewHistoryEntry } from './sql-history'

const base: NewHistoryEntry = {
  connId: 'c1',
  connLabel: 'Micro · produção',
  env: 'prod',
  engine: 'postgres',
  database: 'micro',
  who: 'voce',
  kind: 'leitura',
  sql: 'SELECT 1',
  note: null,
  outcome: 'ok',
  rows: 1,
  ms: 3,
  error: null,
}

describe('histórico do SQL', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'aio-hist-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('grava, corrige a situação e lê de novo do arquivo', async () => {
    const h = new SqlHistory(() => dir)
    await h.add(base)
    const w = await h.add({
      ...base,
      kind: 'alteracao',
      sql: 'UPDATE x SET a = 1 WHERE id = 2',
      outcome: 'pendente',
    })
    await h.add({ ...base, connId: 'c2', who: 'agente', sql: 'SELECT nome FROM clientes' })
    await h.update(w.id, { outcome: 'confirmada', rows: 1 })

    const fresh = new SqlHistory(() => dir)
    const all = await fresh.list()
    expect(all).toHaveLength(3)
    expect(all[0].who).toBe('agente') // mais novo primeiro
    expect(all.find((e) => e.id === w.id)).toMatchObject({ outcome: 'confirmada', rows: 1 })
    expect(await fresh.list({ connId: 'c1' })).toHaveLength(2)
    expect(await fresh.list({ who: 'agente' })).toHaveLength(1)
    expect(await fresh.list({ kinds: ['alteracao'] })).toHaveLength(1)
    expect(await fresh.list({ query: 'clientes' })).toHaveLength(1)
  })

  it('nunca guarda senha, nem no SQL nem no erro', async () => {
    const h = new SqlHistory(() => dir)
    await h.add({
      ...base,
      kind: 'estrutura',
      sql: "CREATE USER 'app'@'%' IDENTIFIED BY 'S3nh@Forte'",
      error: 'falhou com token ghp_abcdefghijklmnopqrstuvwxyz0123456789',
    })
    const text = await readFile(path.join(dir, 'sql-history.jsonl'), 'utf8')
    expect(text).not.toContain('S3nh@Forte')
    expect(text).not.toContain('ghp_abcdefghijklmnopqrstuvwxyz0123456789')
  })

  it('limpar apaga tudo', async () => {
    const h = new SqlHistory(() => dir)
    await h.add(base)
    await h.clear()
    expect(await new SqlHistory(() => dir).list()).toEqual([])
  })
})
