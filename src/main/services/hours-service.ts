import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  applyBrandingInput,
  applyEntryInput,
  applyProjectInput,
  folderNameFor,
  HOURS_CONFIG_FILE,
  HOURS_FOLDER,
  isValidMonth,
  MCP_STATUS_FILE,
  monthOf,
  normalizeConfig,
  normalizeEntries,
  sortEntries,
  type EntryAuthor,
  type HoursBranding,
  type HoursConfig,
  type HoursEntry,
  type HoursProject,
  type MonthFile,
  type MonthInfo,
} from '../../shared/hours'
import { DATA_DIR } from '../../shared/library'

const MONTH_FILE = /^(\d{4}-\d{2})\.json$/

export interface McpStatus {
  lastSeenAt: number | null
  client: string | null
}

/**
 * Lê e grava as Horas em arquivos JSON dentro da biblioteca.
 *
 * Não depende do Electron: o app e o servidor MCP usam esta mesma classe, cada
 * um no seu processo. Por isso nada fica em memória entre uma chamada e outra:
 * toda alteração relê o arquivo, muda e regrava (arquivo temporário + rename).
 */
export class HoursService {
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private readonly getRoot: () => string) {}

  dir(): string {
    return path.join(this.getRoot(), HOURS_FOLDER)
  }

  private configFile(): string {
    return path.join(this.dir(), HOURS_CONFIG_FILE)
  }

  /** Pasta do projeto. O nome vem do arquivo de configuração, então é conferido de novo. */
  projectDir(project: HoursProject): string {
    return path.join(this.dir(), folderNameFor(project.folder))
  }

  private monthFile(project: HoursProject, month: string): string {
    if (!isValidMonth(month)) throw new Error('Mês inválido. Use AAAA-MM.')
    return path.join(this.projectDir(project), `${month}.json`)
  }

  /** Enfileira as alterações deste processo para uma não atropelar a outra. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.catch(() => undefined).then(task)
    this.queue = next
    return next
  }

  private async readJson(file: string): Promise<unknown> {
    let text: string
    try {
      text = await fs.readFile(file, 'utf8')
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw err
    }
    try {
      return JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)
    } catch {
      // Não seguimos em frente: gravar por cima apagaria o que está no arquivo.
      throw new Error(
        `O arquivo ${path.relative(this.getRoot(), file)} não é um JSON válido. Corrija-o e tente de novo.`,
      )
    }
  }

  private async writeJson(file: string, data: unknown): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true })
    const tmp = `${file}.${process.pid}.tmp`
    await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8')
    await fs.rename(tmp, file)
  }

  // ------------------------------------------------------------ projetos

  async getConfig(): Promise<HoursConfig> {
    return normalizeConfig(await this.readJson(this.configFile()))
  }

  saveBranding(input: unknown): Promise<HoursBranding> {
    return this.exclusive(async () => {
      const config = await this.getConfig()
      config.branding = applyBrandingInput(input, config.branding)
      await this.writeJson(this.configFile(), config)
      return config.branding
    })
  }

  /** Cria (sem `id`) ou altera um projeto. */
  saveProject(input: unknown): Promise<HoursProject> {
    return this.exclusive(async () => {
      const config = await this.getConfig()
      const id = (input as { id?: unknown } | null)?.id
      const current = typeof id === 'string' ? config.projects.find((p) => p.id === id) : undefined
      if (typeof id === 'string' && !current) throw new Error('Projeto não encontrado.')
      const clean = applyProjectInput(input, current)

      const sameName = config.projects.find(
        (p) => p.id !== clean.id && p.name.toLowerCase() === clean.name.toLowerCase(),
      )
      if (sameName) throw new Error('Já existe um projeto com esse nome.')

      const project: HoursProject = {
        ...clean,
        folder: current?.folder ?? this.freeFolder(config, clean.name),
      }
      config.projects = current
        ? config.projects.map((p) => (p.id === project.id ? project : p))
        : [...config.projects, project]
      await this.writeJson(this.configFile(), config)
      return project
    })
  }

  private freeFolder(config: HoursConfig, name: string): string {
    const taken = new Set(config.projects.map((p) => folderNameFor(p.folder).toLowerCase()))
    const base = folderNameFor(name)
    let candidate = base
    for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = `${base} ${i}`
    return candidate
  }

  /** Tira o projeto da lista. Os arquivos de lançamentos continuam na pasta. */
  removeProject(projectId: string): Promise<void> {
    return this.exclusive(async () => {
      const config = await this.getConfig()
      config.projects = config.projects.filter((p) => p.id !== projectId)
      await this.writeJson(this.configFile(), config)
    })
  }

  private async project(projectId: string): Promise<HoursProject> {
    const found = (await this.getConfig()).projects.find((p) => p.id === projectId)
    if (!found) throw new Error('Projeto não encontrado.')
    return found
  }

  /** Acha o projeto pelo id ou pelo nome (sem diferenciar maiúsculas). Usado pelo MCP. */
  async findProject(ref: string): Promise<HoursProject> {
    const { projects } = await this.getConfig()
    const wanted = ref.trim().toLowerCase()
    const found = projects.find((p) => p.id === ref) ?? projects.find((p) => p.name.toLowerCase() === wanted)
    if (found) return found
    const names = projects.map((p) => p.name).join(', ') || 'nenhum'
    throw new Error(`Projeto "${ref}" não encontrado. Projetos existentes: ${names}.`)
  }

  // ------------------------------------------------------------ lançamentos

  private async readMonth(project: HoursProject, month: string): Promise<HoursEntry[]> {
    return normalizeEntries(await this.readJson(this.monthFile(project, month)), month)
  }

  private async writeMonth(project: HoursProject, month: string, entries: HoursEntry[]): Promise<void> {
    const file = this.monthFile(project, month)
    if (entries.length === 0) {
      await fs.rm(file, { force: true })
      return
    }
    const data: MonthFile = { version: 1, projectId: project.id, month, entries: sortEntries(entries) }
    await this.writeJson(file, data)
  }

  private async monthsOf(project: HoursProject): Promise<string[]> {
    try {
      const names = await fs.readdir(this.projectDir(project))
      return names.flatMap((n) => MONTH_FILE.exec(n)?.[1] ?? []).sort()
    } catch {
      return []
    }
  }

  async getMonth(projectId: string, month: string): Promise<HoursEntry[]> {
    return this.readMonth(await this.project(projectId), month)
  }

  /** Meses que têm lançamentos, do mais novo para o mais antigo. */
  async listMonths(projectId: string): Promise<MonthInfo[]> {
    const project = await this.project(projectId)
    const out: MonthInfo[] = []
    for (const month of await this.monthsOf(project)) {
      const entries = await this.readMonth(project, month)
      const minutes = entries.reduce((sum, e) => sum + (e.kind === 'work' ? (e.minutes ?? 0) : 0), 0)
      if (entries.length > 0) out.push({ month, entries: entries.length, minutes })
    }
    return out.reverse()
  }

  addEntry(projectId: string, input: unknown, author: EntryAuthor): Promise<HoursEntry> {
    return this.exclusive(async () => {
      const project = await this.project(projectId)
      const entry = applyEntryInput(input, author)
      const month = monthOf(entry.date)
      await this.writeMonth(project, month, [...(await this.readMonth(project, month)), entry])
      return entry
    })
  }

  private async locate(
    project: HoursProject,
    entryId: string,
  ): Promise<{ month: string; entries: HoursEntry[] }> {
    for (const month of (await this.monthsOf(project)).reverse()) {
      const entries = await this.readMonth(project, month)
      if (entries.some((e) => e.id === entryId)) return { month, entries }
    }
    throw new Error('Lançamento não encontrado.')
  }

  /** Altera só os campos enviados. Se a data mudar de mês, o lançamento muda de arquivo. */
  updateEntry(projectId: string, entryId: string, input: unknown, author: EntryAuthor): Promise<HoursEntry> {
    return this.exclusive(async () => {
      const project = await this.project(projectId)
      const { month, entries } = await this.locate(project, entryId)
      const current = entries.find((e) => e.id === entryId)!
      const next = applyEntryInput(input, author, current)
      const nextMonth = monthOf(next.date)
      if (nextMonth === month) {
        await this.writeMonth(
          project,
          month,
          entries.map((e) => (e.id === entryId ? next : e)),
        )
      } else {
        await this.writeMonth(project, nextMonth, [...(await this.readMonth(project, nextMonth)), next])
        await this.writeMonth(
          project,
          month,
          entries.filter((e) => e.id !== entryId),
        )
      }
      return next
    })
  }

  removeEntry(projectId: string, entryId: string): Promise<void> {
    return this.exclusive(async () => {
      const project = await this.project(projectId)
      const { month, entries } = await this.locate(project, entryId)
      await this.writeMonth(
        project,
        month,
        entries.filter((e) => e.id !== entryId),
      )
    })
  }

  // ------------------------------------------------------------ conexão com o Claude

  private mcpFile(): string {
    return path.join(this.getRoot(), DATA_DIR, MCP_STATUS_FILE)
  }

  /** O servidor MCP chama isto a cada uso, para o app mostrar "último uso". */
  async touchMcp(client: string | null): Promise<void> {
    try {
      await this.writeJson(this.mcpFile(), { lastSeenAt: Date.now(), client })
    } catch {
      // só informativo
    }
  }

  async mcpStatus(): Promise<McpStatus> {
    try {
      const raw = (await this.readJson(this.mcpFile())) as Partial<McpStatus> | null
      return {
        lastSeenAt: typeof raw?.lastSeenAt === 'number' ? raw.lastSeenAt : null,
        client: typeof raw?.client === 'string' ? raw.client : null,
      }
    } catch {
      return { lastSeenAt: null, client: null }
    }
  }
}
