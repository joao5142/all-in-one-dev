import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AssistantActivity } from '../../../shared/assistant'
import { DEFAULT_MASKS, parseConnectionUrl, type SqlConnection } from '../../../shared/sql'
import { KvStore } from '../kv-store'
import { buildSqlInstructions, createSqlAgentTools, proposeWrite } from './sql-agent'
import { SqlConnections, type Cipher } from './sql-connections'
import { openDriver, type SqlDriver } from './sql-driver'

const fakeCipher = (on: boolean): Cipher => ({
  available: () => on,
  encrypt: (t) => Buffer.from(`enc:${t}`).toString('base64'),
  decrypt: (d) => Buffer.from(d, 'base64').toString().replace(/^enc:/, ''),
})

describe('conexões e senhas', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'aio-sql-'))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))
  const base = {
    project: 'Acme Legado',
    env: 'prod' as const,
    engine: 'mysql' as const,
    host: 'db.local',
    port: 6033,
    user: 'app',
    database: 'assinatura_digital',
    ssl: true,
    sslVerify: true,
    sslCa: '',
    previewWrites: true,
    agent: 'read' as const,
    masks: DEFAULT_MASKS,
    lockByDefault: true,
  }

  it('fora deste computador: sem SSL ou sem conferir o certificado, não salva', async () => {
    const s = new SqlConnections(new KvStore(() => dir), fakeCipher(true))
    await expect(s.save({ ...base, ssl: false, password: null })).rejects.toThrow(/precisam de SSL/)
    await expect(s.save({ ...base, sslVerify: false, password: null })).rejects.toThrow(
      /conferir o certificado/,
    )
    await expect(s.save({ ...base, host: '127.0.0.1', ssl: false, password: null })).resolves.toBeTruthy()
  })

  it('senha vai para o cofre, nunca para o arquivo de conexões', async () => {
    const s = new SqlConnections(new KvStore(() => dir), fakeCipher(true))
    const { connection, secure } = await s.save({ ...base, password: 'segredo-123' })
    expect(secure).toBe(true)
    expect(connection.hasPassword).toBe(true)
    expect(await s.password(connection.id)).toBe('segredo-123')
    expect(await readFile(path.join(dir, 'sql-connections.json'), 'utf8')).not.toContain('segredo')
    expect(await readFile(path.join(dir, 'sql-secrets.json'), 'utf8')).not.toContain('segredo-123')
    // null mantém, '' apaga
    await s.save({ ...base, id: connection.id, password: null })
    expect(await s.password(connection.id)).toBe('segredo-123')
    await s.save({ ...base, id: connection.id, password: '' })
    expect(await s.password(connection.id)).toBeNull()
    await s.remove(connection.id)
    expect(await s.list()).toEqual([])
  })

  it('sem cofre a senha fica só na memória', async () => {
    const s = new SqlConnections(new KvStore(() => dir), fakeCipher(false))
    const { connection, secure } = await s.save({ ...base, password: 'segredo-123' })
    expect(secure).toBe(false)
    expect(await s.password(connection.id)).toBe('segredo-123')
    const fresh = new SqlConnections(new KvStore(() => dir), fakeCipher(false))
    expect(await fresh.password(connection.id)).toBeNull()
  })
})

const url = process.env.AIO_TEST_PG
describe.skipIf(!url)('ferramentas do agente SQL (PostgreSQL)', () => {
  const p = parseConnectionUrl(url ?? 'postgres://x@x/x')!
  const conn: SqlConnection = {
    id: 'a',
    project: 'Micro',
    env: 'prod',
    engine: 'postgres',
    host: p.host!,
    port: p.port!,
    user: p.user!,
    database: p.database!,
    ssl: false,
    sslVerify: true,
    sslCa: '',
    previewWrites: true,
    agent: 'read',
    masks: ['*cpf*', '*email*'],
    lockByDefault: true,
    hasPassword: true,
  }
  let d: SqlDriver
  const activity: AssistantActivity[] = []
  const tools = (c = conn) =>
    createSqlAgentTools({
      conn: c,
      withDriver: async (task) => task((d ??= await openDriver(c, p.password ?? null))),
      onActivity: (a) => activity.push(a),
    })
  const call = (t: ReturnType<typeof tools>, name: string, input: unknown) =>
    (t[name].execute as unknown as (i: unknown, o: unknown) => Promise<Record<string, unknown>>)(input, {
      toolCallId: 't',
      messages: [],
    })
  afterAll(() => d?.close())

  it('lista, descreve e consulta com colunas ocultas', async () => {
    const t = tools()
    expect(((await call(t, 'sql_tabelas', {})).tabelas as string[]).join(' ')).toMatch(/\benvelopes\b/)
    const desc = await call(t, 'sql_descrever_tabela', { tabela: 'envelope_signers' })
    expect(desc.ocultas_para_voce).toEqual(['email', 'cpf'])
    const r = await call(t, 'sql_consultar', {
      sql: 'SELECT nome, email, cpf FROM envelope_signers ORDER BY id LIMIT 3',
      motivo: 'amostra',
    })
    expect(r.colunas_ocultas).toEqual(['email', 'cpf'])
    expect((r.linhas as unknown[][])[0].slice(1)).toEqual(['•••', '•••'])
    expect(activity.at(-1)).toMatchObject({
      kind: 'read',
      target: 'amostra',
      ok: true,
      sql: expect.stringContaining('SELECT nome'),
    })
    const obs = await call(t, 'sql_consultar', {
      sql: "SELECT 'ligar 11 91234-5678 ou escrever para ana@exemplo.com' AS obs, '52998224725' AS doc, 12345678901 AS id",
      motivo: 'valores',
    })
    expect(obs.linhas).toEqual([['ligar ••• ou escrever para •••', '•••', '12345678901']])
    expect(obs.valores_ocultos).toBe(3)
  })

  it('recusa escrita e mais de um comando; respeita o acesso da conexão', async () => {
    const t = tools()
    expect(
      (await call(t, 'sql_consultar', { sql: "UPDATE envelopes SET status = 'x'", motivo: 'x' })).erro,
    ).toMatch(/só pode ler/)
    expect((await call(t, 'sql_consultar', { sql: 'SELECT 1; SELECT 2', motivo: 'x' })).erro).toMatch(
      /um comando/,
    )
    const schemaOnly = tools({ ...conn, agent: 'schema' })
    expect((await call(schemaOnly, 'sql_consultar', { sql: 'SELECT 1', motivo: 'x' })).erro).toMatch(
      /só vê o schema/,
    )
    expect((await call(schemaOnly, 'sql_tabelas', {})).tabelas).toBeTruthy()
    expect((await call(tools({ ...conn, agent: 'none' }), 'sql_tabelas', {})).erro).toMatch(/fechada/)
    const plan = await call(t, 'sql_plano', { sql: "SELECT * FROM envelopes WHERE status = 'pending'" })
    expect((plan.linhas as unknown[]).length).toBeGreaterThan(0)
  })

  it('instruções trazem conexão, dialeto e o SQL do editor, nunca host ou usuário', () => {
    const text = buildSqlInstructions(conn, 'micro', '2026-12-15', 'SELECT 1')
    expect(text).toMatch(/Micro · ambiente produção · PostgreSQL · banco micro/)
    expect(text).toContain('SELECT 1')
    expect(text).not.toContain(conn.host)
    expect(text).not.toContain(conn.user)
  })
})

describe('alteração proposta pelo agente (fase 2)', () => {
  it('aceita um comando que altera e diz se tem prévia', () => {
    expect(proposeWrite("UPDATE pedidos SET status = 'pago' WHERE id = 4", 'postgres')).toEqual({
      semPrevia: false,
    })
    expect(proposeWrite('ALTER TABLE pedidos ADD COLUMN obs text', 'mysql')).toEqual({ semPrevia: true })
    expect(proposeWrite("DELETE FROM cupons WHERE codigo = 'X'", 'sqlite')).toEqual({ semPrevia: false })
  })

  it('recusa leitura, vários comandos, truques e o que o app nunca roda', () => {
    expect(() => proposeWrite('SELECT 1', 'postgres')).toThrow(/sql_consultar/)
    expect(() => proposeWrite('UPDATE a SET x = 1; DELETE FROM b', 'postgres')).toThrow(/um comando por vez/)
    expect(() => proposeWrite('UPDATE a SET x = 1 /*!, y = 2 */', 'mysql')).toThrow(/esconde código/)
    expect(() => proposeWrite("ATTACH DATABASE '/tmp/x.db' AS x", 'sqlite')).toThrow(/Recusado/)
    expect(() => proposeWrite("VACUUM INTO '/tmp/copia.db'", 'sqlite')).toThrow(/Recusado/)
  })

  it('só existe com o acesso "Propor alterações" e as instruções mudam junto', () => {
    const base: SqlConnection = {
      id: 'c',
      project: 'Loja',
      env: 'dev',
      engine: 'postgres',
      host: '127.0.0.1',
      port: 5432,
      user: 'u',
      database: 'micro',
      ssl: false,
      sslVerify: true,
      sslCa: '',
      previewWrites: true,
      agent: 'read',
      masks: [],
      lockByDefault: false,
      hasPassword: true,
    }
    const tools = (c: SqlConnection) =>
      Object.keys(
        createSqlAgentTools({ conn: c, withDriver: async () => ({}) as never, onActivity: () => undefined }),
      )
    expect(tools(base)).not.toContain('sql_propor_alteracao')
    expect(tools({ ...base, agent: 'write' })).toContain('sql_propor_alteracao')
    expect(buildSqlInstructions({ ...base, agent: 'write' }, 'micro', '2026-12-15', '')).toMatch(
      /sql_propor_alteracao/,
    )
    expect(buildSqlInstructions(base, 'micro', '2026-12-15', '')).toMatch(/fora_do_alcance/)
  })
})
