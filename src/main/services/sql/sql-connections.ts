import type { KvStore } from '../kv-store'
import { checkSqliteFile } from './sqlite-driver'
import {
  transportProblem,
  newConnectionId,
  normalizeConnection,
  type SqlConnection,
  type SqlConnectionInput,
} from '../../../shared/sql'

const CONNECTIONS_KEY = 'sql-connections'
const SECRETS_KEY = 'sql-secrets'

/** Cofre de senhas: no app, o `safeStorage` do Electron (DPAPI no Windows, Keychain no macOS). */
export interface Cipher {
  /** Há criptografia de verdade (no Linux sem chaveiro, o Electron usaria uma chave fixa: não conta). */
  available(): boolean
  encrypt(text: string): string
  decrypt(data: string): string
}

/**
 * Conexões do cliente SQL. Ficam na pasta de dados do app (não na biblioteca:
 * são endereços deste computador). A senha fica à parte, criptografada pelo
 * sistema; sem cofre disponível ela vale só até fechar o app.
 */
export class SqlConnections {
  private readonly session = new Map<string, string>()

  constructor(
    private readonly kv: KvStore,
    private readonly cipher: Cipher,
  ) {}

  private async readJson<T>(key: string, fallback: T): Promise<T> {
    try {
      return (JSON.parse((await this.kv.get(key)) ?? 'null') as T) ?? fallback
    } catch {
      return fallback
    }
  }

  private secrets(): Promise<Record<string, string>> {
    return this.readJson<Record<string, string>>(SECRETS_KEY, {})
  }

  secureStorage(): boolean {
    return this.cipher.available()
  }

  async list(): Promise<SqlConnection[]> {
    const raw = await this.readJson<unknown[]>(CONNECTIONS_KEY, [])
    const secrets = await this.secrets()
    return (Array.isArray(raw) ? raw : [])
      .map(normalizeConnection)
      .filter((c): c is SqlConnection => c !== null)
      .map((c) => ({ ...c, hasPassword: c.id in secrets || this.session.has(c.id) }))
  }

  async get(id: unknown): Promise<SqlConnection> {
    const found = (await this.list()).find((c) => c.id === id)
    if (!found) throw new Error('Conexão não encontrada.')
    return found
  }

  async save(input: SqlConnectionInput): Promise<{ connection: SqlConnection; secure: boolean }> {
    const id = input.id && typeof input.id === 'string' ? input.id : newConnectionId()
    const { password, ...rest } = input
    const conn = normalizeConnection({ ...rest, id })
    if (!conn)
      throw new Error(
        input.engine === 'sqlite'
          ? 'Escolha o arquivo do banco (.sqlite, .sqlite3 ou .db).'
          : 'Informe o host.',
      )
    if (conn.engine === 'sqlite') await checkSqliteFile(conn.database)
    else if (!conn.user) throw new Error('Informe o usuário.')
    const problem = transportProblem(conn)
    if (problem) throw new Error(problem)
    const list = (await this.list()).filter((c) => c.id !== id)
    const store = ({ hasPassword: _h, ...c }: SqlConnection) => c
    const all = [...list, conn].map(store)
    await this.kv.set(CONNECTIONS_KEY, JSON.stringify(all, null, 2))

    let secure = this.cipher.available()
    if (typeof password === 'string') {
      const secrets = await this.secrets()
      delete secrets[id]
      this.session.delete(id)
      if (password) {
        if (secure) secrets[id] = this.cipher.encrypt(password)
        else this.session.set(id, password)
      }
      await this.kv.set(SECRETS_KEY, JSON.stringify(secrets))
    } else secure = secure || !this.session.has(id)
    return { connection: await this.get(id), secure }
  }

  async remove(id: string): Promise<void> {
    const list = (await this.readJson<unknown[]>(CONNECTIONS_KEY, [])).filter(
      (c) => (c as { id?: string })?.id !== id,
    )
    await this.kv.set(CONNECTIONS_KEY, JSON.stringify(list, null, 2))
    const secrets = await this.secrets()
    delete secrets[id]
    this.session.delete(id)
    await this.kv.set(SECRETS_KEY, JSON.stringify(secrets))
  }

  /** A senha, só para abrir a conexão. Nunca vai para a interface nem para o modelo. */
  async password(id: string): Promise<string | null> {
    if (this.session.has(id)) return this.session.get(id) ?? null
    const enc = (await this.secrets())[id]
    if (!enc) return null
    try {
      return this.cipher.decrypt(enc)
    } catch {
      throw new Error(
        'Não consegui abrir a senha guardada (o cofre do sistema mudou?). Digite a senha de novo.',
      )
    }
  }
}
