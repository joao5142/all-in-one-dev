import crypto from 'node:crypto'
import { normalizeAccount, type EmailAccount, type EmailAccountInput } from '../../../shared/email'
import type { KvStore } from '../kv-store'
import type { Cipher } from '../sql/sql-connections'

const ACCOUNTS_KEY = 'email-accounts'
const SECRETS_KEY = 'email-secrets'

/**
 * Contas de e-mail. Ficam na pasta de dados do app, fora da biblioteca. A senha fica à parte,
 * criptografada pelo cofre do sistema; sem cofre, vale só até fechar o app.
 */
export class EmailAccounts {
  private readonly session = new Map<string, string>()

  /** O servidor vai junto da senha: se o arquivo de contas for adulterado, ela não segue para outro. */
  private bind(account: { host: string; port: number }, password: string): string {
    return `${account.host.toLowerCase()}:${account.port}\n${password}`
  }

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

  async list(): Promise<EmailAccount[]> {
    const raw = await this.readJson<unknown[]>(ACCOUNTS_KEY, [])
    const secrets = await this.readJson<Record<string, string>>(SECRETS_KEY, {})
    return (Array.isArray(raw) ? raw : []).flatMap((r) => {
      const a = normalizeAccount(r)
      return a ? [{ ...a, hasPassword: a.id in secrets || this.session.has(a.id) }] : []
    })
  }

  async get(id: unknown): Promise<EmailAccount> {
    const found = (await this.list()).find((a) => a.id === id)
    if (!found) throw new Error('Conta não encontrada.')
    return found
  }

  /** Confere os campos sem gravar (usado também pelo teste de conexão). */
  check(input: EmailAccountInput): Omit<EmailAccount, 'hasPassword'> {
    const account = normalizeAccount({ ...input, id: input?.id ?? crypto.randomUUID() })
    if (!account) throw new Error('Confira o e-mail, o servidor e a porta.')
    if (/(^|\.)(outlook|office365)\.com$/i.test(account.host))
      throw new Error(
        'A Microsoft não aceita mais senha em aplicativos como este. Outlook e Hotmail ainda não funcionam aqui.',
      )
    return account
  }

  /** O Google mostra a senha de app em blocos de quatro letras; os espaços não fazem parte dela. */
  cleanPassword(input: EmailAccountInput): string | null {
    if (typeof input.password !== 'string' || !input.password || input.password.length > 1000) return null
    return input.provider === 'gmail' ? input.password.replace(/\s+/g, '') : input.password
  }

  async save(input: EmailAccountInput): Promise<{ account: EmailAccount; secure: boolean }> {
    const account = this.check(input)
    const before = await this.list()
    const old = before.find((a) => a.id === account.id)
    if (before.some((a) => a.id !== account.id && a.email.toLowerCase() === account.email.toLowerCase()))
      throw new Error('Esta conta já está no app.')
    const password = this.cleanPassword(input)
    // Mudou para onde a senha vai: pede de novo, para ela nunca ir parar em outro servidor.
    if (!password && (!old?.hasPassword || old.host !== account.host || old.port !== account.port))
      throw new Error('Informe a senha.')
    const next = old ? before.map((a) => (a.id === account.id ? account : a)) : [...before, account]
    await this.kv.set(
      ACCOUNTS_KEY,
      JSON.stringify(
        next.map((a) => normalizeAccount(a)),
        null,
        2,
      ),
    )
    const secure = this.cipher.available()
    if (password) {
      const secrets = await this.readJson<Record<string, string>>(SECRETS_KEY, {})
      delete secrets[account.id]
      this.session.delete(account.id)
      if (secure) secrets[account.id] = this.cipher.encrypt(this.bind(account, password))
      else this.session.set(account.id, this.bind(account, password))
      await this.kv.set(SECRETS_KEY, JSON.stringify(secrets))
    }
    return { account: await this.get(account.id), secure }
  }

  async remove(id: string): Promise<void> {
    const rest = (await this.list()).filter((a) => a.id !== id).map((a) => normalizeAccount(a))
    await this.kv.set(ACCOUNTS_KEY, JSON.stringify(rest, null, 2))
    const secrets = await this.readJson<Record<string, string>>(SECRETS_KEY, {})
    delete secrets[id]
    this.session.delete(id)
    await this.kv.set(SECRETS_KEY, JSON.stringify(secrets))
  }

  /** A senha, só para abrir a conexão. Nunca vai para a tela nem para o assistente. */
  async password(account: { id: string; host: string; port: number }): Promise<string> {
    let bound = this.session.get(account.id)
    if (!bound) {
      const secret = (await this.readJson<Record<string, string>>(SECRETS_KEY, {}))[account.id]
      if (!secret) throw new Error('A senha não está guardada. Edite a conta e digite de novo.')
      try {
        bound = this.cipher.decrypt(secret)
      } catch {
        throw new Error('Não consegui abrir a senha guardada. Edite a conta e digite de novo.')
      }
    }
    const prefix = this.bind(account, '')
    if (!bound.startsWith(prefix))
      throw new Error('O servidor da conta mudou. Edite a conta e digite a senha de novo.')
    return bound.slice(prefix.length)
  }
}
