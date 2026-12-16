import { execFile } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import {
  parseGitStatus,
  pickScripts,
  type CustomCommand,
  type RepoCommand,
  type RepoStatus,
} from '../../shared/projects'

/** Roda o git só para LER (status e log), com argumentos fixos e sem shell. */
function git(repoDir: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      // fsmonitor desligado: é uma configuração do repositório que mandaria o git rodar um programa.
      ['-C', repoDir, '--no-pager', '-c', 'core.fsmonitor=false', ...args],
      {
        timeout: 15_000,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
      },
      (error, stdout) => {
        if (!error) return resolve(stdout)
        if ((error as NodeJS.ErrnoException).code === 'ENOENT')
          return reject(new Error('O git não está instalado.'))
        const text = String((error as { stderr?: string }).stderr ?? error.message)
        reject(new Error(text.split('\n')[0].slice(0, 200) || 'O git falhou.'))
      },
    )
  })
}

/** Gerenciador de pacotes do projeto, pelo arquivo de trava. */
function packageManager(dir: string): string {
  if (existsSync(path.join(dir, 'pnpm-lock.yaml'))) return 'pnpm'
  if (existsSync(path.join(dir, 'yarn.lock'))) return 'yarn'
  if (existsSync(path.join(dir, 'bun.lockb')) || existsSync(path.join(dir, 'bun.lock'))) return 'bun'
  return 'npm'
}

const COMPOSE_FILES = ['docker-compose.yml', 'docker-compose.yaml', 'compose.yml', 'compose.yaml']

/**
 * Botões de comando de um repositório: scripts do package.json, docker compose
 * (se houver o arquivo) e os que o usuário adicionou. O texto de cada comando
 * é montado aqui, nunca vem da interface.
 */
export async function repoCommands(dir: string, custom: CustomCommand[]): Promise<RepoCommand[]> {
  const out: RepoCommand[] = []
  try {
    const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8')) as { scripts?: unknown }
    const scripts = pkg.scripts && typeof pkg.scripts === 'object' ? Object.keys(pkg.scripts) : []
    const pm = packageManager(dir)
    for (const name of pickScripts(scripts))
      out.push({ id: `script:${name}`, label: name, kind: 'script', text: `${pm} run ${name}` })
  } catch {
    // Sem package.json (ou ilegível): só os outros comandos.
  }
  if (COMPOSE_FILES.some((f) => existsSync(path.join(dir, f)))) {
    out.push({ id: 'compose:up', label: 'docker up', kind: 'compose', text: 'docker compose up' })
    out.push({ id: 'compose:down', label: 'docker down', kind: 'compose', text: 'docker compose down' })
  }
  for (const c of custom) out.push({ id: `custom:${c.id}`, label: c.label, kind: 'custom', text: c.command })
  return out
}

export async function repoStatus(dir: string, groupId: string, custom: CustomCommand[]): Promise<RepoStatus> {
  const base: RepoStatus = {
    path: dir,
    name: path.basename(dir),
    groupId,
    branch: '',
    changed: 0,
    ahead: 0,
    behind: 0,
    upstream: false,
    lastCommit: null,
    commands: await repoCommands(dir, custom),
    error: null,
  }
  try {
    const status = parseGitStatus(await git(dir, ['status', '--porcelain=v2', '--branch']))
    // Repositório recém-criado não tem commit: o log falha e fica sem "último commit".
    const log = await git(dir, ['log', '-1', '--format=%cI%x1f%s']).catch(() => '')
    const [date, subject] = log.trim().split('\x1f')
    return {
      ...base,
      ...status,
      lastCommit: date && subject !== undefined ? { date, subject: subject.slice(0, 200) } : null,
    }
  } catch (err) {
    return { ...base, error: err instanceof Error ? err.message : String(err) }
  }
}
