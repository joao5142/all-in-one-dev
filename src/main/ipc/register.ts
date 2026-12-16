import { promises as fs } from 'node:fs'
import path from 'node:path'
import { app, dialog, ipcMain, nativeTheme, shell, type BrowserWindow } from 'electron'
import { IPC, type FileFilter } from '../../shared/ipc'
import { isLibraryArea, type LibraryArea, type OpenedFile } from '../../shared/library'
import type { AppContext } from '../app-context'
import type { LibraryWatcher } from '../services/library-watcher'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
  watcher: LibraryWatcher
}

const MAX_OPEN_BYTES = 20 * 1024 * 1024

function assertArea(area: unknown): LibraryArea {
  if (!isLibraryArea(area)) throw new Error('Área desconhecida.')
  return area
}

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`${label} inválido.`)
  return value
}

async function readOpened(filePath: string): Promise<OpenedFile | null> {
  const stat = await fs.stat(filePath)
  if (!stat.isFile() || stat.size > MAX_OPEN_BYTES) return null
  return { path: filePath, name: path.basename(filePath), content: await fs.readFile(filePath, 'utf8') }
}

/** Registra todos os handlers. Cada canal valida a entrada antes de tocar no disco. */
export function registerIpc({ getWindow, ctx, watcher }: Deps): void {
  const { library, kv } = ctx

  const pickFolder = async (title: string): Promise<string | null> => {
    const win = getWindow()
    const opts = { title, properties: ['openDirectory' as const, 'createDirectory' as const] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
  }

  ipcMain.handle(IPC.libraryInfo, () => ctx.info())

  ipcMain.handle(IPC.libraryChooseRoot, async () => {
    const dir = await pickFolder('Escolher pasta da biblioteca')
    if (!dir) return null
    await ctx.setRoot(dir)
    watcher.restart()
    return ctx.info()
  })

  ipcMain.handle(IPC.libraryConfirmRoot, async () => {
    await ctx.setRoot(library.getRoot())
    return ctx.info()
  })

  ipcMain.handle(IPC.backupChoose, async () => {
    const dir = await pickFolder('Escolher pasta de backup')
    if (!dir) return null
    await ctx.setBackupDir(dir)
    await ctx.backup.run()
    return ctx.backupStatus()
  })
  ipcMain.handle(IPC.backupRun, async () => {
    await ctx.backup.run()
    return ctx.backupStatus()
  })
  ipcMain.handle(IPC.backupDisable, async () => {
    await ctx.setBackupDir(null)
    return ctx.backupStatus()
  })

  ipcMain.handle(IPC.libraryTree, (_e, area) => library.tree(assertArea(area)))
  ipcMain.handle(IPC.libraryScan, (_e, area, exts?: unknown) =>
    library.scan(assertArea(area), Array.isArray(exts) ? exts.map(String) : undefined),
  )
  ipcMain.handle(IPC.libraryRead, (_e, area, rel) =>
    library.read(assertArea(area), assertString(rel, 'Caminho')),
  )
  ipcMain.handle(IPC.libraryWrite, (_e, area, rel, content) =>
    library.write(assertArea(area), assertString(rel, 'Caminho'), assertString(content, 'Conteúdo')),
  )
  ipcMain.handle(IPC.libraryCreate, (_e, area, parent, name, kind, content) =>
    library.create(
      assertArea(area),
      assertString(parent, 'Pasta'),
      assertString(name, 'Nome'),
      kind === 'folder' ? 'folder' : 'file',
      typeof content === 'string' ? content : '',
    ),
  )
  ipcMain.handle(IPC.libraryRename, (_e, area, rel, name) =>
    library.rename(assertArea(area), assertString(rel, 'Caminho'), assertString(name, 'Nome')),
  )
  ipcMain.handle(IPC.libraryMove, (_e, area, rel, target) =>
    library.move(assertArea(area), assertString(rel, 'Caminho'), assertString(target, 'Pasta')),
  )
  ipcMain.handle(IPC.libraryTrash, async (_e, area, rel) => {
    const abs = library.resolve(assertArea(area), assertString(rel, 'Caminho'))
    if (abs === library.resolve(assertArea(area), '')) throw new Error('A pasta raiz não pode ser excluída.')
    await shell.trashItem(abs)
  })
  ipcMain.handle(IPC.libraryAsset, (_e, area, rel) =>
    library.asset(assertArea(area), assertString(rel, 'Caminho')),
  )
  ipcMain.handle(IPC.librarySaveAsset, (_e, area, folder, name, data) => {
    if (!(data instanceof Uint8Array)) throw new Error('Imagem inválida.')
    return library.saveAsset(
      assertArea(area),
      assertString(folder, 'Pasta'),
      assertString(name, 'Nome'),
      data,
    )
  })
  ipcMain.handle(IPC.libraryReveal, async (_e, area, rel) => {
    const abs = library.resolve(assertArea(area), assertString(rel, 'Caminho'))
    if (rel === '') await shell.openPath(abs)
    else shell.showItemInFolder(abs)
  })
  ipcMain.handle(IPC.libraryImport, async (_e, area, target, filters?: FileFilter[]) => {
    const win = getWindow()
    const opts = {
      title: 'Importar arquivos',
      properties: ['openFile' as const, 'multiSelections' as const],
      filters: Array.isArray(filters) ? filters : undefined,
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled) return []
    return library.importFiles(assertArea(area), assertString(target, 'Pasta'), res.filePaths)
  })

  ipcMain.handle(IPC.filesOpen, async (_e, filters?: FileFilter[], multiple?: boolean) => {
    const win = getWindow()
    const opts = {
      properties: multiple ? ['openFile' as const, 'multiSelections' as const] : ['openFile' as const],
      filters: Array.isArray(filters) ? filters : undefined,
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled) return []
    const files = await Promise.all(res.filePaths.map(readOpened))
    return files.filter((f): f is OpenedFile => f !== null)
  })

  ipcMain.handle(IPC.filesOpenFolder, async (_e, exts: unknown) => {
    const allowed = new Set((Array.isArray(exts) ? exts : []).map((x) => `.${String(x).toLowerCase()}`))
    const win = getWindow()
    const opts = { properties: ['openDirectory' as const] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || !res.filePaths[0]) return []
    const dir = res.filePaths[0]
    const names = (await fs.readdir(dir)).filter((n) => allowed.has(path.extname(n).toLowerCase()))
    const files = await Promise.all(names.map((n) => readOpened(path.join(dir, n))))
    return files.filter((f): f is OpenedFile => f !== null)
  })

  ipcMain.handle(IPC.filesSaveAs, async (_e, defaultName, content, filters?: FileFilter[]) => {
    const win = getWindow()
    const opts = {
      defaultPath: path.join(app.getPath('documents'), assertString(defaultName, 'Nome')),
      filters: Array.isArray(filters) ? filters : undefined,
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return null
    await fs.writeFile(res.filePath, assertString(content, 'Conteúdo'), 'utf8')
    return res.filePath
  })

  ipcMain.handle(IPC.kvGet, (_e, key) => kv.get(assertString(key, 'Chave')))
  ipcMain.handle(IPC.kvSet, (_e, key, value) =>
    kv.set(assertString(key, 'Chave'), assertString(value, 'Valor')),
  )

  ipcMain.handle(IPC.windowSetTheme, async (_e, mode, background) => {
    nativeTheme.themeSource = mode === 'light' || mode === 'system' ? mode : 'dark'
    const color = typeof background === 'string' && /^#[0-9a-f]{6}$/i.test(background) ? background : null
    if (color) {
      getWindow()?.setBackgroundColor(color)
      // Guardado para a próxima abertura já começar com o fundo certo (sem piscar).
      await ctx.appKv.set('window-background', JSON.stringify({ color, mode: nativeTheme.themeSource }))
    }
  })
  ipcMain.handle(IPC.windowSetZoom, (_e, factor) => {
    const value =
      typeof factor === 'number' && Number.isFinite(factor) ? Math.min(2, Math.max(0.6, factor)) : 1
    getWindow()?.webContents.setZoomFactor(value)
  })
  ipcMain.handle(IPC.windowSetFullScreen, (_e, on) => {
    getWindow()?.setFullScreen(Boolean(on))
  })
  ipcMain.handle(IPC.appVersion, () => app.getVersion())
}
