import { spawn } from 'node:child_process'
import path from 'node:path'
import { dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc'
import { isLocalUrl } from '../../shared/projects'
import type { AppContext } from '../app-context'
import { ProcessRunner } from '../services/process-runner'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

const text = (value: unknown, label: string): string => {
  if (typeof value !== 'string' || !value) throw new Error(`${label} inválido.`)
  return value
}

/** Inicia um programa solto do app (editor, terminal) e avisa se ele não existe. */
function launch(
  command: string,
  args: string[],
  options: { cwd?: string; shell?: boolean } = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, { ...options, detached: true, stdio: 'ignore', windowsHide: false })
      child.once('error', () => resolve(false))
      child.once('spawn', () => {
        child.unref()
        resolve(true)
      })
    } catch {
      resolve(false)
    }
  })
}

/**
 * Canais dos Projetos. A interface nunca manda um comando pronto: ela aponta um
 * repositório do último levantamento e o id de um comando dele, e o texto a
 * executar é o que o processo principal montou.
 */
export function registerProjectsIpc({ getWindow, ctx }: Deps): ProcessRunner {
  const { projects } = ctx
  const runner = new ProcessRunner((event) => getWindow()?.webContents.send(IPC.projectsRunEvent, event))

  ipcMain.handle(IPC.projectsConfig, () => projects.config())
  ipcMain.handle(IPC.projectsAddFolder, async (_e, groupName) => {
    const win = getWindow()
    const opts = {
      title: 'Pasta de um repositório, ou pasta com repositórios dentro',
      properties: ['openDirectory' as const],
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || !res.filePaths[0]) return null
    return projects.addFolder(text(groupName, 'Cliente'), res.filePaths[0])
  })
  ipcMain.handle(IPC.projectsRemoveFolder, (_e, groupId, folder) =>
    projects.removeFolder(text(groupId, 'Cliente'), text(folder, 'Pasta')),
  )
  ipcMain.handle(IPC.projectsRenameGroup, (_e, groupId, name) =>
    projects.renameGroup(text(groupId, 'Cliente'), text(name, 'Nome')),
  )
  ipcMain.handle(IPC.projectsSaveCommands, (_e, repo, commands) =>
    projects.saveCommands(text(repo, 'Repositório'), commands),
  )
  ipcMain.handle(IPC.projectsScan, () => projects.scan())
  ipcMain.handle(IPC.projectsLooseFiles, (_e, groupId) =>
    projects.looseCredentialFiles(text(groupId, 'Cliente')),
  )

  ipcMain.handle(IPC.projectsRuns, () => runner.list())
  ipcMain.handle(IPC.projectsRun, (_e, repoPath, commandId) => {
    const repo = projects.repo(repoPath)
    const command = repo.commands.find((c) => c.id === commandId)
    if (!command) throw new Error('Comando fora da lista. Atualize a tela de Projetos.')
    return runner.start({ repo: repo.path, repoName: repo.name, label: command.label, text: command.text })
  })
  ipcMain.handle(IPC.projectsStop, (_e, id) => runner.stop(text(id, 'Execução')))
  ipcMain.handle(IPC.projectsDismiss, (_e, id) => runner.dismiss(text(id, 'Execução')))

  ipcMain.handle(IPC.projectsOpenEditor, async (_e, repoPath) => {
    const dir = projects.repo(repoPath).path
    // No Windows o "code" é um .cmd e precisa do shell; o caminho vai entre aspas (não pode conter aspas).
    const ok =
      process.platform === 'win32'
        ? !dir.includes('"') && (await launch(`code "${dir}"`, [], { shell: true }))
        : await launch('code', [dir])
    if (!ok) await shell.openPath(dir)
    return ok ? 'editor' : 'folder'
  })
  ipcMain.handle(IPC.projectsOpenTerminal, async (_e, repoPath) => {
    const dir = projects.repo(repoPath).path
    const ok =
      process.platform === 'win32'
        ? await launch('cmd.exe', ['/c', 'start', '', 'cmd.exe', '/K'], { cwd: dir })
        : process.platform === 'darwin'
          ? await launch('open', ['-a', 'Terminal', dir])
          : await launch('x-terminal-emulator', [], { cwd: dir })
    if (!ok) throw new Error('Não consegui abrir o terminal neste sistema.')
  })
  ipcMain.handle(IPC.projectsReveal, async (_e, target) => {
    const file = path.resolve(text(target, 'Caminho'))
    const config = await projects.config()
    const roots = config.groups.flatMap((g) =>
      g.folders.flatMap((f) => [path.resolve(f), path.dirname(path.resolve(f))]),
    )
    // Só o que está nas pastas cadastradas (ou na pasta logo acima, onde ficam os arquivos soltos).
    if (!roots.some((r) => file === r || path.dirname(file) === r || file.startsWith(r + path.sep)))
      throw new Error('Caminho fora das pastas cadastradas.')
    shell.showItemInFolder(file)
  })
  ipcMain.handle(IPC.projectsOpenUrl, (_e, url) => {
    if (typeof url !== 'string' || !isLocalUrl(url)) throw new Error('Só endereços locais (localhost).')
    return shell.openExternal(url)
  })

  return runner
}
