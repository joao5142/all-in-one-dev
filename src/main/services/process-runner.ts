import { spawn, type ChildProcess } from 'node:child_process'
import { localUrlIn, newId, type RunEvent, type RunInfo } from '../../shared/projects'

const MAX_OUTPUT = 40_000
const MAX_RUNS = 30
/** Variáveis do próprio app que os programas iniciados daqui não devem herdar. */
const PRIVATE_ENV = /^(OPENROUTER_|ELECTRON_|DEVSUITE_)/i

interface Run {
  info: RunInfo
  child: ChildProcess | null
}

/**
 * Programas iniciados pelos botões de comando (servidor de desenvolvimento,
 * testes, docker). Guarda só o fim da saída, em memória, e mata a árvore
 * inteira de processos ao parar ou ao fechar o app.
 */
export class ProcessRunner {
  /** Comandos que o usuário mandou parar. */
  private readonly stopped = new Set<string>()
  private runs = new Map<string, Run>()

  constructor(private readonly emit: (event: RunEvent) => void) {}

  list(): RunInfo[] {
    return [...this.runs.values()].map((r) => r.info).sort((a, b) => b.startedAt - a.startedAt)
  }

  start(input: { repo: string; repoName: string; label: string; text: string }): RunInfo {
    const same = [...this.runs.values()].find(
      (r) => r.info.running && r.info.repo === input.repo && r.info.text === input.text,
    )
    if (same) throw new Error(`"${input.label}" já está rodando neste repositório.`)
    if ([...this.runs.values()].filter((r) => r.info.running).length >= 12)
      throw new Error('Já há muitos comandos rodando. Pare algum antes de iniciar outro.')

    const info: RunInfo = {
      id: newId('run-'),
      ...input,
      startedAt: Date.now(),
      running: true,
      exitCode: null,
      url: null,
      output: '',
    }
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !PRIVATE_ENV.test(k)))
    // O texto do comando passa pelo shell, como se fosse digitado no terminal dentro da pasta.
    // `detached` (fora do Windows) cria um grupo de processos, para parar todos de uma vez.
    const child = spawn(input.text, {
      cwd: input.repo,
      shell: true,
      windowsHide: true,
      detached: process.platform !== 'win32',
      env: { ...env, FORCE_COLOR: '0', NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const run: Run = { info, child }
    this.runs.set(info.id, run)
    this.trim()

    const onData = (data: Buffer) => {
      // eslint-disable-next-line no-control-regex
      const chunk = data.toString('utf8').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
      info.output = (info.output + chunk).slice(-MAX_OUTPUT)
      info.url ??= localUrlIn(info.output)
      this.emit({ type: 'output', id: info.id, chunk, url: info.url })
    }
    child.stdout?.on('data', onData)
    child.stderr?.on('data', onData)
    const finish = (code: number | null, note?: string) => {
      if (!info.running) return
      info.running = false
      // Parado pelo usuário não é erro (no Windows o taskkill deixa código 1): fica sem código.
      if (this.stopped.delete(info.id)) code = null
      info.exitCode = code
      run.child = null
      if (note) onData(Buffer.from(`\n${note}\n`))
      this.emit({ type: 'exit', id: info.id, exitCode: code })
    }
    child.on('error', (err) => finish(-1, `Não consegui iniciar: ${err.message}`))
    child.on('exit', (code) => finish(code))
    this.emit({ type: 'start', run: info })
    return info
  }

  stop(id: string): void {
    const run = this.runs.get(id)
    if (!run?.child?.pid) return
    this.stopped.add(id)
    killTree(run.child.pid)
  }

  /** Tira da lista um comando que já terminou. */
  dismiss(id: string): void {
    if (!this.runs.get(id)?.info.running) this.runs.delete(id)
  }

  stopAll(): void {
    for (const run of this.runs.values()) if (run.child?.pid) killTree(run.child.pid)
  }

  private trim(): void {
    const done = this.list().filter((r) => !r.running)
    for (const old of done.slice(MAX_RUNS)) this.runs.delete(old.id)
  }
}

/** Para o processo e os filhos dele (o `npm run dev` inicia outros programas). */
function killTree(pid: number): void {
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    } else {
      process.kill(-pid, 'SIGTERM')
      setTimeout(() => {
        try {
          process.kill(-pid, 'SIGKILL')
        } catch {
          // Já terminou.
        }
      }, 3000).unref()
    }
  } catch {
    // Já terminou.
  }
}
