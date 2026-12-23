import path from 'node:path'
import { app, ipcMain, nativeImage, nativeTheme, type BrowserWindow, type Tray } from 'electron'
import { APP_NAME, canBeWindowIcon, isLogoDataUrl } from '../shared/brand'
import { IPC, type AppCommand } from '../shared/ipc'
import { registerAssistantIpc } from './ipc/register-assistant'
import { registerDocsIpc } from './ipc/register-docs'
import { registerHoursIpc } from './ipc/register-hours'
import { registerProjectsIpc } from './ipc/register-projects'
import { registerHttpIpc } from './ipc/register-http'
import { registerEmailIpc } from './ipc/register-email'
import { registerTransferIpc } from './ipc/register-transfer'
import { registerSqlIpc } from './ipc/register-sql'
import type { SqlRuntime } from './ipc/register-sql'
import type { ProcessRunner } from './services/process-runner'
import { registerProposalsIpc } from './ipc/register-proposals'
import { registerUpdatesIpc } from './ipc/register-updates'
import { registerIpc } from './ipc/register'
import { buildAppMenu, createTray } from './menu'
import { AppContext } from './app-context'
import { LibraryWatcher } from './services/library-watcher'
import { createMainWindow } from './window'
import { hardenElectron } from './security'

// O app se chamava "Dev Suite". O nome mudou, a pasta de dados não: lá estão o .env, os ajustes
// e o caminho da biblioteca. Precisa vir antes de qualquer uso de userData (inclusive o lock abaixo).
app.setName(APP_NAME)
// Testes de ponta a ponta (e2e/): dados, biblioteca e documentos numa pasta temporária, nunca os
// reais. Só vale rodando do código (npm run e2e); o app instalado ignora a variável.
const testHome = !app.isPackaged ? process.env['AIO_TEST_HOME'] : undefined
if (testHome) {
  app.setPath('appData', path.join(testHome, 'AppData'))
  app.setPath('documents', path.join(testHome, 'Documents'))
  app.setPath('home', testHome)
}
app.setPath('userData', path.join(app.getPath('appData'), 'Dev Suite'))

if (!app.requestSingleInstanceLock()) {
  app.quit()
}

// Interface em português: datas e campos nativos (calendário, corretor) seguem o mesmo idioma.
app.commandLine.appendSwitch('lang', 'pt-BR')

let mainWindow: BrowserWindow | null = null
let tray: Tray | null = null
let runner: ProcessRunner | null = null
let sqlRuntime: SqlRuntime | null = null

const iconPath = (): string =>
  app.isPackaged
    ? path.join(process.resourcesPath, 'resources', 'icon.png')
    : path.join(__dirname, '../../resources/icon.png')

function send(command: AppCommand): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(IPC.appCommand, command)
}

function showWindow(): void {
  if (!mainWindow) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

app.on('second-instance', showWindow)

hardenElectron()

void app.whenReady().then(async () => {
  const ctx = await AppContext.create()
  const watcher = new LibraryWatcher(
    ctx.library,
    (area) => mainWindow?.webContents.send(IPC.libraryChanged, area),
    () => mainWindow?.webContents.send(IPC.hoursChanged),
  )
  registerIpc({ getWindow: () => mainWindow, ctx, watcher })
  registerHoursIpc({ getWindow: () => mainWindow, ctx })
  registerDocsIpc({ getWindow: () => mainWindow, ctx })
  registerProposalsIpc({ getWindow: () => mainWindow, ctx })
  runner = registerProjectsIpc({ getWindow: () => mainWindow, ctx })
  registerHttpIpc()
  registerEmailIpc({ getWindow: () => mainWindow, ctx })
  registerTransferIpc({ getWindow: () => mainWindow })
  sqlRuntime = registerSqlIpc({ getWindow: () => mainWindow, ctx })
  registerAssistantIpc({ getWindow: () => mainWindow, ctx })
  registerUpdatesIpc({ getWindow: () => mainWindow, ctx })
  scheduleBackups(ctx)

  // Tema e fundo da última sessão, para a janela não abrir piscando em outra cor.
  let background = '#111318'
  try {
    const saved = JSON.parse((await ctx.appKv.get('window-background')) ?? 'null') as {
      color?: string
      mode?: 'light' | 'dark' | 'system'
    } | null
    if (saved?.color) background = saved.color
    nativeTheme.themeSource = saved?.mode ?? 'dark'
  } catch {
    nativeTheme.themeSource = 'dark'
  }
  mainWindow = createMainWindow(iconPath(), background)
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  watcher.start()
  buildAppMenu(send)
  tray = createTray(iconPath(), send, showWindow)

  // Logo do usuário como ícone da janela e da bandeja (só PNG/JPG em data URL; o resto volta ao padrão).
  ipcMain.handle(IPC.windowSetIcon, (_e, dataUrl: unknown) => {
    const custom =
      isLogoDataUrl(dataUrl) && canBeWindowIcon(dataUrl) ? nativeImage.createFromDataURL(dataUrl) : null
    const image = custom && !custom.isEmpty() ? custom : nativeImage.createFromPath(iconPath())
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setIcon(image)
    tray?.setImage(image.resize({ width: 16, height: 16 }))
  })

  app.on('activate', () => {
    if (!mainWindow) mainWindow = createMainWindow(iconPath(), '#111318')
  })
})

const BACKUP_EVERY_MS = 10 * 60 * 1000

/** Backup automático: alguns segundos depois de abrir, a cada 10 min e ao sair. */
function scheduleBackups(ctx: AppContext): void {
  const runIfEnabled = () => (ctx.backupStatus().dir ? ctx.backup.run() : Promise.resolve(null))
  setTimeout(() => void runIfEnabled(), 15_000)
  setInterval(() => void runIfEnabled(), BACKUP_EVERY_MS)

  let finalBackupDone = false
  app.on('before-quit', (event) => {
    if (finalBackupDone || !ctx.backupStatus().dir) return
    event.preventDefault()
    finalBackupDone = true
    // Não deixa o app preso se o disco de backup estiver lento ou desconectado.
    const timeout = new Promise((resolve) => setTimeout(resolve, 8000))
    void Promise.race([ctx.backup.run(), timeout]).finally(() => app.quit())
  })
}

let sqlClosed = false
app.on('before-quit', (event) => {
  // Banco: desfaz as prévias abertas e fecha as sessões antes de sair (no máximo 3 s).
  if (!sqlRuntime || sqlClosed) return
  event.preventDefault()
  sqlClosed = true
  const timeout = new Promise((resolve) => setTimeout(resolve, 3000))
  void Promise.race([sqlRuntime.shutdown(), timeout]).finally(() => app.quit())
})

app.on('will-quit', () => {
  // Nada iniciado pelos Projetos fica rodando depois de fechar o app.
  runner?.stopAll()
  tray?.destroy()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
