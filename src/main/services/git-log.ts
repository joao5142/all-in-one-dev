import { execFile } from 'node:child_process'
import { isValidDate } from '../../shared/hours'

export interface GitCommit {
  hash: string
  date: string
  author: string
  email: string
  message: string
  /** Arquivos alterados (só quando pedido com `files`). */
  files?: string[]
}

const MAX_COMMITS = 1000
const FIELD = '\x1f'
const RECORD = '\x1e'
const END = '\x1d'

/**
 * Commits de um repositório num período, só leitura. É o único ponto do
 * assistente que executa um programa: sempre `git log`, com argumentos fixos
 * (sem shell), e o modelo só escolhe datas e autor, que são conferidos antes.
 */
export function gitCommits(
  repoDir: string,
  options: { since: unknown; until: unknown; author?: unknown; files?: boolean },
): Promise<{ commits: GitCommit[]; more: boolean }> {
  const { since, until, author } = options
  if (!isValidDate(since) || !isValidDate(until)) throw new Error('Informe as datas no formato AAAA-MM-DD.')
  if (author !== undefined && (typeof author !== 'string' || !/^[\p{L}\d .@_+-]{1,80}$/u.test(author))) {
    throw new Error('Autor inválido.')
  }
  const args = [
    '-C', repoDir, '--no-pager', '-c', 'core.fsmonitor=false', '-c', 'core.quotePath=false', 'log', '--all', '--no-merges',
    `--since=${since} 00:00:00`, `--until=${until} 23:59:59`, '--date=short', `-n${MAX_COMMITS + 1}`,
    `--pretty=format:${RECORD}%h${FIELD}%ad${FIELD}%an${FIELD}%ae${FIELD}%s%n%b${END}`,
    ...(options.files ? ['--name-only'] : []),
    ...(author ? [`--author=${author}`] : []),
  ] // prettier-ignore
  return new Promise((resolve, reject) => {
    execFile(
      'git',
      args,
      {
        timeout: 20_000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' },
      },
      (error, stdout) => {
        if (error) {
          const text = String((error as { stderr?: string }).stderr ?? error.message)
          if (/not a git repository/i.test(text))
            return reject(new Error('Esta pasta não é um repositório git.'))
          if ((error as NodeJS.ErrnoException).code === 'ENOENT')
            return reject(new Error('O git não está instalado.'))
          return reject(new Error(`O git falhou: ${text.split('\n')[0].slice(0, 200)}`))
        }
        const commits = stdout
          .split(RECORD)
          .map((r) => {
            const [head, files = ''] = r.split(END)
            return { fields: head.trim().split(FIELD), files: files.split(/\r?\n/).filter(Boolean) }
          })
          .filter((r) => r.fields.length === 5)
          .map(({ fields: [hash, date, name, email, message], files }) => ({
            hash,
            date,
            author: name,
            email,
            message: message.trim().slice(0, 500),
            ...(options.files ? { files } : {}),
          }))
        resolve({ commits: commits.slice(0, MAX_COMMITS), more: commits.length > MAX_COMMITS })
      },
    )
  })
}
