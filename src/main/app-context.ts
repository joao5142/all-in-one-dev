import path from 'node:path'
import { app } from 'electron'
import type { BackupStatus, LibraryInfo } from '../shared/ipc'
import { AREA_FOLDER, DATA_DIR, LIBRARY_AREAS, LIBRARY_DATA_KEYS, type LibraryArea } from '../shared/library'
import { BackupService } from './services/backup-service'
import { HoursService } from './services/hours-service'
import { KvRouter, KvStore } from './services/kv-store'
import { LibraryService } from './services/library-service'
import { ProjectsService } from './services/projects-service'
import { ProposalsService } from './services/proposals-service'

interface LibraryConfig {
  backupDir?: string | null
}

/**
 * Estado do processo principal: onde está a biblioteca, os armazenamentos de
 * dados e o backup. Criado uma vez em `index.ts`.
 */
export class AppContext {
  readonly appKv = new KvStore(() => path.join(app.getPath('userData'), 'data'))
  readonly libraryKv: KvStore
  readonly kv: KvRouter
  readonly library: LibraryService
  readonly backup: BackupService
  readonly hours: HoursService
  readonly proposals: ProposalsService
  readonly projects: ProjectsService
  private config: LibraryConfig = {}

  private constructor(
    root: string,
    private configured: boolean,
  ) {
    this.library = new LibraryService(root)
    this.libraryKv = new KvStore(() => path.join(this.library.getRoot(), DATA_DIR))
    this.kv = new KvRouter(this.appKv, this.libraryKv, LIBRARY_DATA_KEYS)
    this.hours = new HoursService(() => this.library.getRoot())
    this.proposals = new ProposalsService(() => this.library.getRoot())
    this.projects = new ProjectsService(this.appKv)
    this.backup = new BackupService(
      () => this.library.getRoot(),
      () => this.config.backupDir ?? null,
    )
  }

  static async create(): Promise<AppContext> {
    const appKv = new KvStore(() => path.join(app.getPath('userData'), 'data'))
    const saved = await appKv.get('library-root')
    const root = saved ? (JSON.parse(saved) as string) : path.join(app.getPath('documents'), 'Dev Suite')
    const ctx = new AppContext(root, Boolean(saved))
    await ctx.library.ensureStructure()
    await ctx.loadConfig()
    return ctx
  }

  private async loadConfig(): Promise<void> {
    try {
      this.config = JSON.parse((await this.libraryKv.get('config')) ?? '{}') as LibraryConfig
    } catch {
      this.config = {}
    }
  }

  private saveConfig(): Promise<void> {
    return this.libraryKv.set('config', JSON.stringify(this.config, null, 2))
  }

  /** Troca a pasta da biblioteca (os dados do Foco e o backup vão junto com ela). */
  async setRoot(root: string): Promise<void> {
    this.library.setRoot(root)
    await this.library.ensureStructure()
    await this.appKv.set('library-root', JSON.stringify(root))
    this.configured = true
    await this.loadConfig()
  }

  async setBackupDir(dir: string | null): Promise<void> {
    if (dir) {
      const problem = BackupService.validateTarget(this.library.getRoot(), dir)
      if (problem) throw new Error(problem)
    }
    this.config.backupDir = dir
    await this.saveConfig()
  }

  backupStatus(): BackupStatus {
    const last = this.backup.last
    return {
      dir: this.config.backupDir ?? null,
      lastAt: last?.at ?? null,
      lastCopied: last?.copied ?? 0,
      lastError: last?.error ?? null,
    }
  }

  info(): LibraryInfo {
    const root = this.library.getRoot()
    return {
      root,
      configured: this.configured,
      areas: Object.fromEntries(LIBRARY_AREAS.map((a) => [a, path.join(root, AREA_FOLDER[a])])) as Record<
        LibraryArea,
        string
      >,
      backup: this.backupStatus(),
    }
  }
}
