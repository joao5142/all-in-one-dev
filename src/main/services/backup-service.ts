import { promises as fs } from 'node:fs'
import path from 'node:path'

export interface BackupResult {
  /** Quando terminou (ms). */
  at: number
  copied: number
  unchanged: number
  error?: string
}

/** Pastas que nunca entram no backup. */
const SKIP = new Set(['node_modules', '.git'])

/**
 * Espelha a biblioteca numa pasta de backup: copia arquivos novos ou
 * alterados (tamanho ou data diferentes). Não apaga nada do backup, então um
 * arquivo excluído por engano continua lá.
 */
export class BackupService {
  private running: Promise<BackupResult> | null = null
  last: BackupResult | null = null

  constructor(
    private readonly getSource: () => string,
    private readonly getTarget: () => string | null,
  ) {}

  /** Erro em texto se o destino não serve (vazio, igual ou dentro da biblioteca). */
  static validateTarget(source: string, target: string): string | null {
    const src = path.resolve(source)
    const dst = path.resolve(target)
    if (src === dst) return 'O backup precisa ficar numa pasta diferente da biblioteca.'
    if (dst.startsWith(src + path.sep)) return 'O backup não pode ficar dentro da biblioteca.'
    if (src.startsWith(dst + path.sep)) return 'O backup não pode ficar numa pasta que contém a biblioteca.'
    return null
  }

  /** Roda um backup; chamadas simultâneas reaproveitam o mesmo. */
  run(): Promise<BackupResult> {
    if (!this.running) {
      this.running = this.execute().finally(() => {
        this.running = null
      })
    }
    return this.running
  }

  private async execute(): Promise<BackupResult> {
    const source = this.getSource()
    const target = this.getTarget()
    const result: BackupResult = { at: Date.now(), copied: 0, unchanged: 0 }
    try {
      if (!target) throw new Error('Nenhuma pasta de backup configurada.')
      const problem = BackupService.validateTarget(source, target)
      if (problem) throw new Error(problem)
      await this.copyDir(source, target, result)
    } catch (err) {
      result.error = err instanceof Error ? err.message : String(err)
    }
    result.at = Date.now()
    this.last = result
    return result
  }

  private async copyDir(src: string, dst: string, result: BackupResult): Promise<void> {
    await fs.mkdir(dst, { recursive: true })
    for (const entry of await fs.readdir(src, { withFileTypes: true })) {
      if (SKIP.has(entry.name) || entry.name.endsWith('.tmp')) continue
      const from = path.join(src, entry.name)
      const to = path.join(dst, entry.name)
      if (entry.isDirectory()) {
        await this.copyDir(from, to, result)
      } else if (entry.isFile()) {
        const [a, b] = await Promise.all([fs.stat(from), fs.stat(to).catch(() => null)])
        if (b && b.size === a.size && Math.abs(b.mtimeMs - a.mtimeMs) < 2000) {
          result.unchanged++
          continue
        }
        await fs.copyFile(from, to)
        await fs.utimes(to, a.atime, a.mtime)
        result.copied++
      }
    }
  }
}
