import { execFile } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import { gitCommits, type GitCommit } from './git-log'

export interface RepoCommit extends GitCommit {
  /** Nome do repositório (a pasta), quando a fonte é uma pasta com vários repositórios. */
  repo: string
}

const isRepo = (dir: string): boolean => existsSync(path.join(dir, '.git'))

/**
 * Repositórios git de uma pasta liberada: a própria pasta, se for um repositório,
 * ou as subpastas DIRETAS que forem (ex.: `Empresa/Repositories/*`). Não desce
 * mais que um nível de propósito: uma pasta "da empresa" com arquivos soltos e
 * os repositórios lá dentro não vira fonte por engano.
 */
export async function findGitRepos(root: string): Promise<string[]> {
  if (isRepo(root)) return [root]
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => [])
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
    .map((e) => path.join(root, e.name))
    .filter(isRepo)
    .sort((a, b) => a.localeCompare(b))
}

/** Valor de um `git config` (o do repositório ou, se não houver, o global). */
function gitConfig(repoDir: string, key: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-C', repoDir, 'config', '--get', key],
      { timeout: 5_000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } },
      (error, stdout) => resolve(error ? null : stdout.trim() || null),
    )
  })
}

/** Nome e e-mail do git configurados para o repositório: quem o usuário é, quando ele não disse. */
export async function gitUserIdentities(repoDir: string): Promise<string[]> {
  const values = await Promise.all([gitConfig(repoDir, 'user.email'), gitConfig(repoDir, 'user.name')])
  return values.filter((v): v is string => !!v)
}

/**
 * Um commit é do usuário quando o nome ou o e-mail do autor bate com uma das
 * identidades (sem diferenciar maiúsculas). Um trecho basta: "joao5142" pega
 * "45145741+joao5142@users.noreply.github.com", que é o e-mail que o GitHub
 * usa nos commits feitos pela web ou com o e-mail privado ligado.
 */
export function isMine(commit: { author: string; email: string }, identities: string[]): boolean {
  const name = commit.author.toLowerCase()
  const email = commit.email.toLowerCase()
  return identities.some((raw) => {
    const id = raw.trim().toLowerCase()
    if (!id) return false
    return id.includes('@') ? email === id || email.includes(id) : name === id || email.includes(id)
  })
}

export interface SourceCommits {
  repos: number
  commits: RepoCommit[]
  failed: string[]
  /** Identidades usadas no filtro. */
  identities: string[]
  /** Autores que apareceram no período (os mais frequentes), para o usuário reconhecer os seus. */
  authors: Array<{ author: string; email: string; commits: number }>
}

/**
 * Commits de todos os repositórios de uma fonte num período. Busca todos os
 * autores numa chamada só por repositório e filtra aqui pelas identidades do
 * usuário: as informadas nos Ajustes ou, sem elas, o nome e o e-mail do git.
 */
export async function gitCommitsInSource(
  root: string,
  options: {
    since: unknown
    until: unknown
    identities?: string[]
    author?: string
    allAuthors?: boolean
    files?: boolean
  },
): Promise<SourceCommits> {
  const repos = await findGitRepos(root)
  if (repos.length === 0) throw new Error('Nenhum repositório git nesta pasta (nem nas subpastas diretas).')
  const commits: RepoCommit[] = []
  const failed: string[] = []
  const used = new Set<string>()
  const authors = new Map<string, { author: string; email: string; commits: number }>()
  // Poucos de cada vez: podem ser dezenas de repositórios e cada um é um processo do git.
  for (let i = 0; i < repos.length; i += 6) {
    await Promise.all(
      repos.slice(i, i + 6).map(async (dir) => {
        const repo = path.basename(dir)
        try {
          const identities = options.author
            ? [options.author]
            : options.identities?.length
              ? options.identities
              : await gitUserIdentities(dir)
          identities.forEach((id) => used.add(id))
          const result = await gitCommits(dir, {
            since: options.since,
            until: options.until,
            files: options.files,
          })
          for (const c of result.commits) {
            const key = c.email.toLowerCase()
            const seen = authors.get(key) ?? { author: c.author, email: c.email, commits: 0 }
            seen.commits++
            authors.set(key, seen)
            if (options.allAuthors || isMine(c, identities)) commits.push({ ...c, repo })
          }
        } catch {
          failed.push(repo)
        }
      }),
    )
  }
  commits.sort((a, b) => a.date.localeCompare(b.date) || a.repo.localeCompare(b.repo))
  return {
    repos: repos.length,
    commits,
    failed,
    identities: [...used],
    authors: [...authors.values()].sort((a, b) => b.commits - a.commits).slice(0, 12),
  }
}
