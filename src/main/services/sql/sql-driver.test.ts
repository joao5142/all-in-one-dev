/**
 * Contra bancos de verdade. Rodam só com as variáveis abaixo (no dia a dia, pulam):
 *   AIO_TEST_PG=postgres://postgres:senha@127.0.0.1:5432/micro
 *   AIO_TEST_MYSQL=mysql://app:senha@127.0.0.1:3306/assinatura_digital
 */
import { afterAll, describe, expect, it } from 'vitest'
import { checkSql, parseConnectionUrl, type SqlConnection } from '../../../shared/sql'
import { describeDbError, openDriver, type SqlDriver } from './sql-driver'

const targets = [
  ['PostgreSQL', process.env.AIO_TEST_PG],
  ['MySQL', process.env.AIO_TEST_MYSQL],
] as const

for (const [label, url] of targets) {
  describe.skipIf(!url)(`driver ${label}`, () => {
    const p = parseConnectionUrl(url ?? 'mysql://x@x/x')!
    const conn: SqlConnection = {
      id: 't',
      project: 'Teste',
      env: 'dev',
      engine: p.engine,
      host: p.host!,
      port: p.port!,
      user: p.user!,
      database: p.database!,
      ssl: false,
      sslVerify: true,
      sslCa: '',
      previewWrites: true,
      agent: 'read',
      masks: [],
      lockByDefault: false,
      hasPassword: true,
    }
    let d: SqlDriver
    const run = async (sql: string, readOnly = true, maxRows = 5) => {
      d ??= await openDriver(conn, p.password ?? null)
      return d.run(checkSql(sql, conn.engine).statements, { readOnly, maxRows, timeoutMs: 5000 })
    }
    afterAll(() => d?.close())

    it('lê com limite de linhas e textos sem fuso', async () => {
      const r = await run(
        "SELECT status, created_at FROM envelopes WHERE status = 'pending' ORDER BY created_at",
      )
      expect(r.columns.map((c) => c.name)).toEqual(['status', 'created_at'])
      expect(r.rows).toHaveLength(5)
      expect(r.truncated).toBe(true)
      expect(String(r.rows[0][1])).toMatch(/^2026-12-01[ T]10:00:00/)
      const g = await run(
        'SELECT status, COUNT(*) AS n FROM envelopes GROUP BY status ORDER BY n DESC',
        true,
        50,
      )
      expect(g.rows[0].map(String)).toEqual(['pending', '14'])
      expect(g.truncated).toBe(false)
    })

    it('índices da tabela com colunas e unicidade', async () => {
      d ??= await openDriver(conn, p.password ?? null)
      const idx = await d.indexes('envelopes')
      const pk = idx.find((i) => i.columns.length === 1 && i.columns[0] === 'id')
      expect(pk?.unique).toBe(true)
      expect(idx.every((i) => typeof i.name === 'string' && Array.isArray(i.columns))).toBe(true)
    })

    it('a transação só de leitura barra escrita mesmo se passar pela checagem', async () => {
      await expect(run("UPDATE envelopes SET status = 'x' WHERE 1 = 0")).rejects.toThrow()
      d = await openDriver(conn, p.password ?? null)
      const still = await run("SELECT COUNT(*) FROM envelopes WHERE status = 'x'")
      expect(Number(still.rows[0][0])).toBe(0)
    })

    it('escreve fora do modo leitura e conta as linhas', async () => {
      const r = await run("UPDATE envelopes SET updated_at = updated_at WHERE status = 'draft'", false)
      expect(r.affected).toBe(1)
    })

    it('schema: tabelas, colunas com PK e FK, bancos e plano', async () => {
      d ??= await openDriver(conn, p.password ?? null)
      const tables = (await d.tables()).map((t) => t.name)
      expect(tables).toEqual(expect.arrayContaining(['envelopes', 'envelope_signers', 'envelope_documents']))
      const cols = await d.columns('envelope_signers')
      expect(cols.find((c) => c.name === 'id')?.key).toBe('PK')
      expect(cols.find((c) => c.name === 'envelope_id')).toMatchObject({ key: 'FK', ref: 'envelopes.id' })
      expect(await d.databases()).toContain(p.database)
      const plan = await d.explain('SELECT * FROM envelopes WHERE id = ' + "'x'")
      expect(plan.rows.length).toBeGreaterThan(0)
    })

    it('tempo esgotado cancela', async () => {
      d ??= await openDriver(conn, p.password ?? null)
      const slow = label === 'MySQL' ? 'SELECT SLEEP(3)' : 'SELECT pg_sleep(3)'
      await expect(d.run([slow], { readOnly: true, maxRows: 5, timeoutMs: 500 })).rejects.toThrow()
      d = await openDriver(conn, p.password ?? null)
    })

    it('prévia: transação aberta, desfaz e confirma', async () => {
      const w = await openDriver(conn, p.password ?? null)
      const other = await openDriver(conn, p.password ?? null)
      const count = async () =>
        Number(
          (
            await other.run(["SELECT COUNT(*) FROM envelopes WHERE status = 'teste_previa'"], {
              readOnly: true,
              maxRows: 5,
              timeoutMs: 5000,
            })
          ).rows[0][0],
        )
      try {
        const sql = "UPDATE envelopes SET status = 'teste_previa' WHERE status = 'draft'"
        const r = await w.run([sql], { readOnly: false, hold: true, maxRows: 5, timeoutMs: 5000 })
        expect(r.affected).toBe(1)
        expect(await count()).toBe(0) // ninguém vê antes de confirmar
        await w.rollback()
        expect(await count()).toBe(0)
        await w.run([sql], { readOnly: false, hold: true, maxRows: 5, timeoutMs: 5000 })
        await w.commit()
        expect(await count()).toBe(1)
        await w.run(["UPDATE envelopes SET status = 'draft' WHERE status = 'teste_previa'"], {
          readOnly: false,
          hold: true,
          maxRows: 5,
          timeoutMs: 5000,
        })
        await w.commit()
        expect(await count()).toBe(0)
        // Erro no meio da prévia: o que já tinha rodado é desfeito.
        await expect(
          w.run(
            [
              "UPDATE envelopes SET status = 'teste_previa' WHERE status = 'draft'",
              'SELECT * FROM nao_existe',
            ],
            {
              readOnly: false,
              hold: true,
              maxRows: 5,
              timeoutMs: 5000,
            },
          ),
        ).rejects.toThrow()
        expect(await count()).toBe(0)
      } finally {
        await w.close()
        await other.close()
      }
    })

    it('tempo esgotado para a consulta também no servidor', async () => {
      const s = await openDriver(conn, p.password ?? null)
      const slow = label === 'MySQL' ? 'SELECT SLEEP(20) AS aio_lento' : 'SELECT pg_sleep(20) AS aio_lento'
      // Sem o limite do próprio servidor, para testar o cancelamento pelo app.
      const started = Date.now()
      await expect(s.run([slow], { readOnly: false, maxRows: 5, timeoutMs: 800 })).rejects.toThrow()
      expect(Date.now() - started).toBeLessThan(6000)
      await new Promise((r) => setTimeout(r, 800))
      const watch = await openDriver(conn, p.password ?? null)
      const sql =
        label === 'MySQL'
          ? "SELECT COUNT(*) FROM information_schema.PROCESSLIST WHERE INFO LIKE 'SELECT SLEEP(20) AS aio_lento%'"
          : "SELECT COUNT(*) FROM pg_stat_activity WHERE query LIKE 'SELECT pg_sleep(20) AS aio_lento%' AND state = 'active'"
      const left = await watch.run([sql], { readOnly: true, maxRows: 5, timeoutMs: 5000 })
      expect(Number(left.rows[0][0])).toBe(0)
      await watch.close()
      await s.close().catch(() => undefined)
    })

    it('cancelar pede ao servidor para parar', async () => {
      const s = await openDriver(conn, p.password ?? null)
      const slow = label === 'MySQL' ? 'SELECT SLEEP(20)' : 'SELECT pg_sleep(20)'
      const started = Date.now()
      setTimeout(() => void s.cancelServer(), 300)
      // MySQL devolve 1 quando o SLEEP é interrompido; PostgreSQL dá erro de cancelamento.
      await s.run([slow], { readOnly: false, maxRows: 5, timeoutMs: 30_000 }).catch(() => undefined)
      expect(Date.now() - started).toBeLessThan(3000)
      await s.close().catch(() => undefined)
    })

    // Com AIO_TEST_CA (certificado da autoridade de teste), o servidor de teste fala TLS.
    it.skipIf(!process.env.AIO_TEST_CA)(
      'TLS: conecta só com o certificado certo e confere de verdade',
      async () => {
        const tls = { ...conn, ssl: true, sslVerify: true, sslCa: process.env.AIO_TEST_CA! }
        const d2 = await openDriver(tls, p.password ?? null)
        const sql =
          label === 'MySQL'
            ? "SHOW SESSION STATUS LIKE 'Ssl_version'"
            : 'SELECT ssl, version FROM pg_stat_ssl WHERE pid = pg_backend_pid()'
        const r = await d2.run([sql], { readOnly: true, maxRows: 5, timeoutMs: 5000 })
        expect(String(r.rows[0][1])).toMatch(/^TLSv1\.[23]$/)
        await d2.close()
        // Sem a autoridade da empresa, o certificado não é aceito.
        await expect(openDriver({ ...tls, sslCa: '' }, p.password ?? null)).rejects.toThrow(
          /certificate|self.signed|unable/i,
        )
        await expect(openDriver({ ...tls, sslCa: '/nao/existe.pem' }, p.password ?? null)).rejects.toThrow(
          /Não achei o certificado/,
        )
      },
    )

    it('fora deste computador sem SSL nem abre a conexão', async () => {
      await expect(openDriver({ ...conn, host: 'db.exemplo.com.br' }, 'x')).rejects.toThrow(/precisam de SSL/)
      await expect(
        openDriver({ ...conn, host: 'db.exemplo.com.br', ssl: true, sslVerify: false }, 'x'),
      ).rejects.toThrow(/conferir o certificado/)
    })

    it('nome de tabela vindo de fora não vira SQL (consulta preparada)', async () => {
      d ??= await openDriver(conn, p.password ?? null)
      for (const evil of [
        "envelopes' OR '1'='1",
        'envelopes"; DROP TABLE envelopes; --',
        "x' UNION SELECT user(),2,3,4,5,6 -- ",
      ])
        expect(await d.columns(evil)).toEqual([])
      expect((await d.tables()).map((t) => t.name)).toContain('envelopes')
    })

    it('erro de senha não mostra a senha', async () => {
      const bad = await openDriver(conn, 'senha-errada-123').catch((e) =>
        describeDbError(e, 'senha-errada-123'),
      )
      expect(String(bad)).toMatch(/recusados/)
      expect(String(bad)).not.toContain('senha-errada-123')
    })
  })
}
