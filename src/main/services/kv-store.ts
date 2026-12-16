import { promises as fs } from 'node:fs'
import path from 'node:path'

/**
 * Armazenamento chave → texto em arquivos JSON (um arquivo por chave).
 * Gravações da mesma chave são enfileiradas e atômicas (arquivo temporário + rename).
 */
export class KvStore {
  private queue = new Map<string, Promise<void>>()

  constructor(private readonly getDir: () => string) {}

  private fileFor(key: string): string {
    if (!/^[\w.-]+$/.test(key)) throw new Error(`Chave inválida: ${key}`)
    return path.join(this.getDir(), `${key}.json`)
  }

  async get(key: string): Promise<string | null> {
    try {
      return await fs.readFile(this.fileFor(key), 'utf8')
    } catch {
      return null
    }
  }

  set(key: string, value: string): Promise<void> {
    const file = this.fileFor(key)
    const previous = this.queue.get(file) ?? Promise.resolve()
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        await fs.mkdir(path.dirname(file), { recursive: true })
        const tmp = `${file}.tmp`
        await fs.writeFile(tmp, value, 'utf8')
        await fs.rename(tmp, file)
      })
    this.queue.set(file, next)
    return next
  }
}

/** Manda cada chave para o armazenamento certo: biblioteca ou pasta do app. */
export class KvRouter {
  constructor(
    private readonly app: KvStore,
    private readonly library: KvStore,
    private readonly libraryKeys: readonly string[],
  ) {}

  private storeFor(key: string): KvStore {
    return this.libraryKeys.includes(key) ? this.library : this.app
  }

  get(key: string): Promise<string | null> {
    return this.storeFor(key).get(key)
  }

  set(key: string, value: string): Promise<void> {
    return this.storeFor(key).set(key, value)
  }
}
