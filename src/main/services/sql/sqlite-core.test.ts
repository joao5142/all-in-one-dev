import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SqliteCore, SqliteDenied } from './sqlite-core'
import { checkSqliteFile, openSqlite, type SqliteChannel } from './sqlite-driver'
import type { SqlConnection } from '../../../shared/sql'

// O autorizador do SQLite chegou no Node 24 (o do Electron 45). No Node 22 estes testes são pulados;
// o teste de ponta a ponta (e2e/sqlite.e2e.cjs) roda sempre, dentro do Electron.
const hasAuthorizer =
  typeof (new DatabaseSync(':memory:') as unknown as { setAuthorizer?: unknown }).setAuthorizer === 'function'

let dir = ''
let file = ''

function seed(target: string): void {
  const db = new DatabaseSync(target)
  db.exec(`
    CREATE TABLE clientes (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, email TEXT UNIQUE, cpf TEXT);
    CREATE TABLE pedidos (
      id INTEGER PRIMARY KEY, cliente_id INTEGER NOT NULL REFERENCES clientes(id),
      total NUMERIC NOT NULL, criado_em TEXT NOT NULL
    );
    CREATE VIEW vw_total AS SELECT cliente_id, SUM(total) AS total FROM pedidos GROUP BY cliente_id;
    INSERT INTO clientes VALUES (1, 'Ana', 'ana@exemplo.com', '529.982.247-25'), (2, 'Bruno', 'b@exemplo.com', NULL);
    INSERT INTO pedidos VALUES (1, 1, 10.5, '2026-12-01'), (2, 1, 20, '2026-12-02'), (3, 2, 7, '2026-12-03');
    WITH RECURSIVE n(v) AS (SELECT 1 UNION ALL SELECT v + 1 FROM n WHERE v < 50)
    INSERT INTO pedidos SELECT 100 + v, 1, v, '2026-11-01' FROM n;
  `)
  db.close()
}

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'aio-sqlite-'))
  file = path.join(dir, 'loja.sqlite')
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const count = (sql: string): number => {
  const db = new DatabaseSync(file)
  const n = Number((db.prepare(sql).get() as { n: number }).n)
  db.close()
  return n
}

describe.skipIf(!hasAuthorizer)('SQLite: leitura e travas', () => {
  beforeEach(() => seed(file))

  it('lê com colunas, tipos e limite de linhas', () => {
    const core = new SqliteCore(file)
    const r = core.run(['SELECT id, nome, email FROM clientes ORDER BY id'], true, false, 10)
    expect(r.columns.map((c) => c.name)).toEqual(['id', 'nome', 'email'])
    expect(r.columns[0].type).toBe('integer')
    expect(r.rows[0]).toEqual([1, 'Ana', 'ana@exemplo.com'])
    const many = core.run(['SELECT * FROM pedidos'], true, false, 10)
    expect(many.rows.length).toBe(11) // limite + 1: o driver corta e marca "havia mais"
    core.close()
  })

  it('leitura recusa alteração mesmo se a classificação errar (o SQLite confere)', () => {
    const core = new SqliteCore(file)
    for (const sql of [
      "INSERT INTO clientes (nome) VALUES ('x')",
      'UPDATE clientes SET nome = 1',
      'DELETE FROM pedidos',
      'DROP TABLE pedidos',
      'CREATE TABLE t (a)',
      "WITH x AS (SELECT 1) INSERT INTO clientes (nome) SELECT 'y' FROM x",
    ]) {
      expect(() => core.run([sql], true, false, 10), sql).toThrow(SqliteDenied)
    }
    core.close()
    expect(count('SELECT COUNT(*) AS n FROM clientes')).toBe(2)
    expect(count('SELECT COUNT(*) AS n FROM pedidos')).toBe(53)
  })

  it('nunca abre ou cria outro arquivo, nem com o cadeado aberto', () => {
    const core = new SqliteCore(file)
    const other = path.join(dir, 'outro.db')
    const copy = path.join(dir, 'copia.db')
    expect(() => core.run([`ATTACH DATABASE '${other}' AS x`], false, false, 10)).toThrow()
    expect(() => core.run([`VACUUM INTO '${copy}'`], false, false, 10)).toThrow()
    expect(() => core.run(["SELECT load_extension('x')"], false, false, 10)).toThrow()
    expect(existsSync(other)).toBe(false)
    expect(existsSync(copy)).toBe(false)
    core.close()
  })

  it('transação e PRAGMA perigoso ficam com o app', () => {
    const core = new SqliteCore(file)
    expect(() => core.run(['BEGIN'], false, false, 10)).toThrow(SqliteDenied)
    expect(() => core.run(['COMMIT'], false, false, 10)).toThrow(SqliteDenied)
    expect(() => core.run(['PRAGMA writable_schema = ON'], false, false, 10)).toThrow(SqliteDenied)
    expect(() => core.run(['PRAGMA query_only = OFF'], true, false, 10)).toThrow(SqliteDenied)
    // PRAGMA de schema é leitura
    const info = core.run(["SELECT name FROM pragma_table_info('clientes')"], true, false, 10)
    expect(info.rows.map((r) => r[0])).toEqual(['id', 'nome', 'email', 'cpf'])
    core.close()
  })

  it('prévia: desfaz e confirma', () => {
    const core = new SqliteCore(file)
    const r = core.run(["UPDATE clientes SET nome = 'X' WHERE id = 1"], false, true, 10)
    expect(r.affected).toBe(1)
    core.rollback()
    expect(core.run(['SELECT nome FROM clientes WHERE id = 1'], true, false, 1).rows[0][0]).toBe('Ana')
    core.run(["UPDATE clientes SET nome = 'Ana Souza' WHERE id = 1"], false, true, 10)
    core.commit()
    core.close()
    expect(count("SELECT COUNT(*) AS n FROM clientes WHERE nome = 'Ana Souza'")).toBe(1)
  })

  it('schema: tabelas, view, PK, FK e UQ', () => {
    const core = new SqliteCore(file)
    expect(core.tables()).toEqual([
      { name: 'clientes', kind: 'table', rows: null },
      { name: 'pedidos', kind: 'table', rows: null },
      { name: 'vw_total', kind: 'view', rows: null },
    ])
    const cols = core.columns('pedidos')
    expect(cols.find((c) => c.name === 'id')?.key).toBe('PK')
    expect(cols.find((c) => c.name === 'cliente_id')).toMatchObject({ key: 'FK', ref: 'clientes.id' })
    expect(core.columns('clientes').find((c) => c.name === 'email')?.key).toBe('UQ')
    expect(core.explain('SELECT * FROM pedidos WHERE id = 1')[0][0]).toMatch(/SEARCH|SCAN/)
    // Índices: o UNIQUE de email aparece com a coluna.
    expect(core.indexes('clientes').find((i) => i.columns[0] === 'email')).toMatchObject({ unique: true })
    expect(core.indexes('pedidos')).toEqual(expect.any(Array))
    core.close()
  })
})

describe('SQLite: arquivo', () => {
  it('recusa caminho sem extensão de banco e arquivo que não é SQLite', async () => {
    const txt = path.join(dir, 'senhas.txt')
    writeFileSync(txt, 'x')
    await expect(checkSqliteFile(txt)).rejects.toThrow(/sqlite/i)
    const fake = path.join(dir, 'falso.db')
    writeFileSync(fake, 'isto não é um banco')
    await expect(checkSqliteFile(fake)).rejects.toThrow(/não é um banco SQLite/)
    await expect(checkSqliteFile(path.join(dir, 'nao-existe.db'))).rejects.toThrow(/não encontrado/)
    await expect(checkSqliteFile('relativo.db')).rejects.toThrow()
  })

  it.skipIf(!hasAuthorizer)('driver: converte o resultado e marca quando havia mais linhas', async () => {
    seed(file)
    // SQLite na mesma thread (a thread de verdade é testada no e2e).
    const spawn = async (f: string): Promise<SqliteChannel> => {
      const core = new SqliteCore(f)
      return {
        request: async (req) => (req.op === 'close' ? core.close() : core.handle(req)),
        terminate: () => undefined,
      }
    }
    const conn = { id: 'x', engine: 'sqlite', database: file } as SqlConnection
    const d = await openSqlite(conn, spawn)
    const r = await d.run(['SELECT id FROM pedidos ORDER BY id'], {
      readOnly: true,
      maxRows: 5,
      timeoutMs: 5000,
    })
    expect(r.rows.length).toBe(5)
    expect(r.truncated).toBe(true)
    expect(await d.databases()).toEqual(['main'])
    await d.close()
  })
})
