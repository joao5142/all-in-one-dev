import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_MASKS, type SqlConnection, type SqlResult } from '../../../shared/sql'
import { KvStore } from '../kv-store'
import { SqlConnections, type Cipher } from './sql-connections'
import type { RunOptions, SqlDriver } from './sql-driver'
import { SqlHistory } from './sql-history'
import { SqlRunner } from './sql-runner'
import { SqlSessions } from './sql-sessions'

/** Banco de mentira: guarda o que rodou e se a transação foi confirmada ou desfeita. */
class FakeDriver implements SqlDriver {
  ran: Array<{ statements: string[]; opts: RunOptions }> = []
  committed = false
  rolledBack = false
  cancelled = false
  closed = false
  constructor(private readonly slow = false) {}
  async run(statements: string[], opts: RunOptions): Promise<SqlResult> {
    this.ran.push({ statements, opts })
    if (this.slow) await new Promise((r) => setTimeout(r, 200))
    if (this.cancelled) throw new Error('canceling statement due to user request')
    const read = opts.readOnly
    return {
      columns: read ? [{ name: 'n' }] : [],
      rows: read ? [[1]] : [],
      rowCount: 1,
      truncated: false,
      affected: read ? null : 3,
      ms: 1,
      messages: [],
    }
  }
  databases = async () => ['db']
  tables = async () => []
  columns = async () => []
  indexes = async () => []
  explain = async () => ({
    columns: [],
    rows: [],
    rowCount: 0,
    truncated: false,
    affected: null,
    ms: 0,
    messages: [],
  })
  commit = async () => void (this.committed = true)
  rollback = async () => void (this.rolledBack = true)
  cancelServer = async () => void (this.cancelled = true)
  close = async () => void (this.closed = true)
}

const cipher: Cipher = { available: () => true, encrypt: (t) => t, decrypt: (t) => t }

describe('SqlRunner (regras de execução, sem banco)', () => {
  let dir: string
  let drivers: FakeDriver[]
  let runner: SqlRunner
  let history: SqlHistory
  let expired: string[]
  let slow = false
  const ids: Record<string, string> = {}

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'aio-runner-'))
    drivers = []
    expired = []
    slow = false
    const open = async () => {
      const d = new FakeDriver(slow)
      drivers.push(d)
      return d
    }
    const connections = new SqlConnections(new KvStore(() => dir), cipher)
    history = new SqlHistory(() => dir)
    runner = new SqlRunner({
      connections,
      sessions: new SqlSessions(connections, open),
      history,
      open,
      onPendingExpired: (id) => expired.push(id),
      holdMs: { local: 50, dev: 50, staging: 50, prod: 50 },
    })
    const base: Omit<SqlConnection, 'id' | 'hasPassword' | 'env' | 'engine'> = {
      project: 'Teste',
      host: '127.0.0.1',
      port: 3306,
      user: 'u',
      database: 'db',
      ssl: false,
      sslVerify: true,
      sslCa: '',
      previewWrites: true,
      agent: 'read',
      masks: DEFAULT_MASKS,
      lockByDefault: false,
    }
    for (const [name, env, engine] of [
      ['dev', 'dev', 'mysql'],
      ['prod', 'prod', 'postgres'],
      ['local', 'local', 'mysql'],
    ] as const)
      ids[name] = (
        await runner.save({ ...base, env, engine, previewWrites: name !== 'local', password: 's' })
      ).connection.id
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  const outcomes = async () =>
    (await history.list({ kinds: ['leitura', 'alteracao', 'estrutura'] })).map((e) => e.outcome)

  it('leitura roda só leitura e vai para o histórico', async () => {
    const r = await runner.run('r1', ids.dev, null, 'SELECT 1', { locked: true })
    expect(r.kind).toBe('result')
    expect(drivers[0].ran[0].opts.readOnly).toBe(true)
    expect(await outcomes()).toEqual(['ok'])
  })

  it('cadeado fechado recusa alteração, sem tocar no banco', async () => {
    await expect(runner.run('r1', ids.dev, null, 'UPDATE t SET a = 1', { locked: true })).rejects.toThrow(
      /só leitura/,
    )
    expect(drivers).toHaveLength(0)
    expect(await outcomes()).toEqual(['recusada'])
  })

  it('produção pede confirmação digitada antes de rodar', async () => {
    const r = await runner.run('r1', ids.prod, null, 'UPDATE t SET a = 1 WHERE id = 2', { locked: false })
    expect(r).toMatchObject({ kind: 'confirm', typed: true, irreversible: false })
    expect(drivers).toHaveLength(0)
  })

  it('prévia: transação aberta; confirmar e desfazer fecham a sessão própria', async () => {
    const p = await runner.run('r1', ids.dev, null, 'DELETE FROM t', { locked: false })
    expect(p).toMatchObject({ kind: 'preview', noWhere: true })
    expect(drivers[0].ran[0].opts).toMatchObject({ readOnly: false, hold: true })
    await runner.finish('r1', 'commit')
    expect(drivers[0]).toMatchObject({ committed: true, closed: true })
    await runner.run('r2', ids.dev, null, 'UPDATE t SET a = 1 WHERE id = 2', { locked: false })
    await runner.finish('r2', 'rollback')
    expect(drivers[1]).toMatchObject({ rolledBack: true, committed: false, closed: true })
    await expect(runner.finish('r2', 'commit')).rejects.toThrow(/já foi/)
    expect((await outcomes()).sort()).toEqual(['confirmada', 'desfeita'])
  })

  it('prévia sem decisão desfaz sozinha e avisa a tela', async () => {
    await runner.run('r1', ids.dev, null, 'UPDATE t SET a = 1 WHERE id = 2', { locked: false })
    await new Promise((r) => setTimeout(r, 120))
    expect(drivers[0].rolledBack).toBe(true)
    expect(expired).toEqual(['r1'])
    expect(await outcomes()).toEqual(['expirou'])
  })

  it('estrutura no MySQL avisa que não dá para desfazer; local sem prévia roda direto', async () => {
    expect(await runner.run('r1', ids.dev, null, 'ALTER TABLE t ADD c INT', { locked: false })).toMatchObject(
      {
        kind: 'confirm',
        irreversible: true,
      },
    )
    const r = await runner.run('r2', ids.dev, null, 'ALTER TABLE t ADD c INT', {
      locked: false,
      confirmed: true,
    })
    expect(r).toMatchObject({ kind: 'result', wrote: true })
    const local = await runner.run('r3', ids.local, null, 'UPDATE t SET a = 1', { locked: false })
    expect(local).toMatchObject({ kind: 'result', wrote: true })
    const kinds = (await history.list({ kinds: ['alteracao', 'estrutura'] })).map((e) => e.kind)
    expect(kinds.sort()).toEqual(['alteracao', 'estrutura'])
  })

  it('cancelar pede ao servidor para parar e registra como cancelada', async () => {
    slow = true
    const running = runner.run('r1', ids.dev, null, 'SELECT demora_fake()', { locked: true }).catch((e) => e)
    await new Promise((r) => setTimeout(r, 50))
    await runner.cancel('r1')
    expect(String(await running)).toMatch(/cancel/)
    expect(drivers[0].cancelled).toBe(true)
    expect(await outcomes()).toEqual(['cancelada'])
  })

  it('fechar o app desfaz as prévias abertas', async () => {
    await runner.run('r1', ids.dev, null, 'UPDATE t SET a = 1 WHERE id = 2', { locked: false })
    await runner.shutdown()
    expect(drivers[0].rolledBack).toBe(true)
    expect(await outcomes()).toEqual(['desfeita'])
  })

  it('conexões: criar, editar e apagar entram no histórico (nunca a senha)', async () => {
    const events = (await history.list({ kinds: ['conexao'] })).map((e) => e.note)
    expect(events).toEqual(['conexão criada', 'conexão criada', 'conexão criada'])
    await runner.remove(ids.local)
    const all = JSON.stringify(await history.list({}))
    expect(all).toContain('conexão apagada')
    expect(all).not.toContain('"s"')
  })
})
