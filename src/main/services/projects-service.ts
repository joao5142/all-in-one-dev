import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import {
  looksLikeCredentialFile,
  newId,
  normalizeCommands,
  normalizeProjects,
  type ProjectsConfig,
  type RepoStatus,
} from '../../shared/projects'
import { findGitRepos } from './git-repos'
import type { KvStore } from './kv-store'
import { repoStatus } from './repo-status'

const KEY = 'projects'

/**
 * Pastas de repositórios por cliente. A lista fica nos dados do app (os caminhos
 * são deste computador) e é a única fonte do que pode ser lido ou executado:
 * a interface só aponta repositórios que saíram do último levantamento.
 */
export class ProjectsService {
  /** Repositórios encontrados no último levantamento (caminho → status). */
  private known = new Map<string, RepoStatus>()

  constructor(private readonly kv: KvStore) {}

  async config(): Promise<ProjectsConfig> {
    try {
      return normalizeProjects(JSON.parse((await this.kv.get(KEY)) ?? '{}'))
    } catch {
      return normalizeProjects({})
    }
  }

  private async save(config: ProjectsConfig): Promise<ProjectsConfig> {
    const clean = normalizeProjects(config)
    await this.kv.set(KEY, JSON.stringify(clean, null, 2))
    return clean
  }

  /** Liga uma pasta a um cliente (cria o cliente se o nome for novo). A pasta precisa ter repositório git. */
  async addFolder(groupName: string, folder: string): Promise<ProjectsConfig> {
    const name = groupName.trim()
    if (!name) throw new Error('Informe o nome do cliente.')
    const dir = path.resolve(folder)
    if ((await findGitRepos(dir)).length === 0)
      throw new Error('Esta pasta não é um repositório git nem tem repositórios nas subpastas diretas.')
    const config = await this.config()
    if (config.groups.some((g) => g.folders.some((f) => path.resolve(f) === dir)))
      throw new Error('Esta pasta já está na lista.')
    const group = config.groups.find((g) => g.name.toLowerCase() === name.toLowerCase())
    if (group) group.folders.push(dir)
    else config.groups.push({ id: newId('g-'), name, folders: [dir] })
    return this.save(config)
  }

  async removeFolder(groupId: string, folder: string): Promise<ProjectsConfig> {
    const config = await this.config()
    for (const g of config.groups) if (g.id === groupId) g.folders = g.folders.filter((f) => f !== folder)
    config.groups = config.groups.filter((g) => g.folders.length > 0)
    return this.save(config)
  }

  async renameGroup(groupId: string, name: string): Promise<ProjectsConfig> {
    const config = await this.config()
    const group = config.groups.find((g) => g.id === groupId)
    if (!group || !name.trim()) throw new Error('Nome inválido.')
    group.name = name.trim()
    return this.save(config)
  }

  async saveCommands(repo: string, commands: unknown): Promise<ProjectsConfig> {
    this.repo(repo)
    const config = await this.config()
    const clean = normalizeCommands(commands)
    if (clean.length) config.commands[repo] = clean
    else delete config.commands[repo]
    return this.save(config)
  }

  /** Estado do git e comandos de todos os repositórios das pastas cadastradas. */
  async scan(): Promise<RepoStatus[]> {
    const config = await this.config()
    const jobs: Array<{ dir: string; groupId: string }> = []
    for (const group of config.groups) {
      for (const folder of group.folders) {
        for (const dir of await findGitRepos(folder)) {
          if (!jobs.some((j) => j.dir === dir)) jobs.push({ dir, groupId: group.id })
        }
      }
    }
    const out: RepoStatus[] = []
    // Poucos de cada vez: cada repositório são dois processos do git.
    for (let i = 0; i < jobs.length; i += 6) {
      out.push(
        ...(await Promise.all(
          jobs.slice(i, i + 6).map((j) => repoStatus(j.dir, j.groupId, config.commands[j.dir] ?? [])),
        )),
      )
    }
    this.known = new Map(out.map((r) => [r.path, r]))
    return out
  }

  /** Repositório do último levantamento; qualquer outro caminho é recusado. */
  repo(repoPath: unknown): RepoStatus {
    const found = typeof repoPath === 'string' ? this.known.get(repoPath) : undefined
    if (!found) throw new Error('Repositório fora da lista. Atualize a tela de Projetos.')
    return found
  }

  /**
   * Arquivos com NOME de senha ou chave soltos nas pastas do cliente (a pasta
   * cadastrada e a pasta acima dela), fora dos repositórios. Só os nomes são
   * lidos; o conteúdo nunca é aberto.
   */
  async looseCredentialFiles(groupId: string): Promise<string[]> {
    const group = (await this.config()).groups.find((g) => g.id === groupId)
    if (!group) return []
    const dirs = new Set<string>()
    for (const folder of group.folders) {
      if (existsSync(path.join(folder, '.git'))) continue
      dirs.add(folder)
      const parent = path.dirname(folder)
      // Não sobe até a raiz do disco nem até a pasta do usuário.
      if (
        parent !== folder &&
        path.dirname(parent) !== parent &&
        parent.split(path.sep).filter(Boolean).length >= 3
      )
        dirs.add(parent)
    }
    const found: string[] = []
    for (const dir of dirs) {
      const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
      for (const e of entries)
        if (e.isFile() && looksLikeCredentialFile(e.name)) found.push(path.join(dir, e.name))
    }
    return found.sort().slice(0, 50)
  }
}
