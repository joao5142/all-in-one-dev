import type { SqlConnection } from '../../../shared/sql'
import { describeDbError, openDriver, type SqlDriver } from './sql-driver'
import type { SqlConnections } from './sql-connections'

const IDLE_MS = 10 * 60 * 1000

/** Sessões abertas por conexão e banco; fecham sozinhas depois de 10 min paradas. */
export class SqlSessions {
  private readonly open = new Map<string, { driver: Promise<SqlDriver>; used: number }>()
  private readonly timer: NodeJS.Timeout

  constructor(
    private readonly connections: SqlConnections,
    /** Abre a conexão (trocado nos testes por um banco de mentira). */
    private readonly openDb: typeof openDriver = openDriver,
  ) {
    this.timer = setInterval(() => void this.sweep(), 60_000)
    this.timer.unref()
  }

  private key = (id: string, db: string) => `${id}::${db}`

  /** Roda `task` numa sessão; abre se precisar e traduz o erro do banco. */
  async with<T>(
    conn: SqlConnection,
    database: string | null,
    task: (d: SqlDriver) => Promise<T>,
  ): Promise<T> {
    const db = database || conn.database
    const key = this.key(conn.id, db)
    let entry = this.open.get(key)
    const password = await this.connections.password(conn.id)
    if (!entry) {
      entry = { driver: this.openDb(conn, password, db || undefined), used: Date.now() }
      this.open.set(key, entry)
      entry.driver.catch(() => this.open.delete(key))
    }
    entry.used = Date.now()
    try {
      return await task(await entry.driver)
    } catch (err) {
      // eslint-disable-next-line preserve-caught-error -- sem `cause` de propósito: o erro original pode trazer a senha; só sai a mensagem limpa
      throw new Error(describeDbError(err, password))
    }
  }

  /** Pede ao servidor para parar o que estiver rodando nas sessões de uma conexão, e fecha. */
  async cancel(id: string): Promise<void> {
    const mine = [...this.open.entries()].filter(([key]) => key.startsWith(`${id}::`))
    await Promise.all(mine.map(([, e]) => e.driver.then((d) => d.cancelServer()).catch(() => undefined)))
    await this.drop(id)
  }

  /** Fecha as sessões de uma conexão (cancela o que estiver rodando, editou ou apagou a conexão). */
  async drop(id: string): Promise<void> {
    for (const [key, entry] of this.open) {
      if (!key.startsWith(`${id}::`)) continue
      this.open.delete(key)
      void entry.driver.then((d) => d.close()).catch(() => undefined)
    }
  }

  private async sweep(): Promise<void> {
    const now = Date.now()
    for (const [key, entry] of this.open) {
      if (now - entry.used < IDLE_MS) continue
      this.open.delete(key)
      void entry.driver.then((d) => d.close()).catch(() => undefined)
    }
  }

  async closeAll(): Promise<void> {
    clearInterval(this.timer)
    const all = [...this.open.values()]
    this.open.clear()
    await Promise.all(all.map((e) => e.driver.then((d) => d.close()).catch(() => undefined)))
  }
}
