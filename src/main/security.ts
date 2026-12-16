import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isLoopbackUrl } from '../shared/net'
import { app, ipcMain, session, shell, type IpcMainInvokeEvent, type WebContents } from 'electron'

/**
 * Travas do Electron que valem para o app inteiro. Chamar antes de criar
 * janelas e registrar o IPC.
 *
 * - IPC: só a página do próprio app (o arquivo index.html empacotado, ou o
 *   servidor de desenvolvimento) pode chamar o processo principal.
 * - Nenhuma janela navega para fora do app, abre <webview> nem janelas novas.
 * - Links externos: só https (http só para este computador) e mailto, no navegador.
 * - Permissões do navegador: só notificações, área de transferência e tela cheia.
 */

const ALLOWED_PERMISSIONS = new Set([
  'notifications',
  'clipboard-sanitized-write',
  'clipboard-read',
  'fullscreen',
])

/** Pode abrir no navegador? https, mailto e http só para este computador. */
export function isSafeExternalUrl(raw: string): boolean {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return false
  }
  if (url.username || url.password) return false
  if (url.protocol === 'https:' || url.protocol === 'mailto:') return true
  return url.protocol === 'http:' && isLoopbackUrl(url)
}

export function openExternalSafely(raw: string): void {
  if (isSafeExternalUrl(raw)) void shell.openExternal(raw)
}

function rendererUrls(): { file: string; dev: string | null } {
  const file = pathToFileURL(path.join(__dirname, '../renderer/index.html')).href
  const dev = !app.isPackaged ? (process.env['ELECTRON_RENDERER_URL'] ?? null) : null
  return { file, dev }
}

/** A chamada veio da página do app, no quadro principal? */
export function isTrustedSender(
  frameUrl: string | undefined,
  isMainFrame: boolean,
  { file, dev }: { file: string; dev: string | null } = rendererUrls(),
): boolean {
  if (!frameUrl || !isMainFrame) return false
  const noHash = frameUrl.split('#')[0].split('?')[0]
  if (noHash === file) return true
  if (dev) {
    try {
      return new URL(frameUrl).origin === new URL(dev).origin
    } catch {
      return false
    }
  }
  return false
}

const trusted = (event: IpcMainInvokeEvent): boolean => {
  const frame = event.senderFrame
  return isTrustedSender(frame?.url, frame !== null && frame === event.sender.mainFrame)
}

function guardContents(contents: WebContents): void {
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(({ url }) => {
    openExternalSafely(url)
    return { action: 'deny' }
  })
  const block = (event: Electron.Event, url: string): void => {
    if (url === contents.getURL()) return
    event.preventDefault()
    openExternalSafely(url)
  }
  contents.on('will-navigate', block)
  contents.on('will-redirect', block)
}

let installed = false

export function hardenElectron(): void {
  if (installed) return
  installed = true

  // Todo handler de IPC registrado daqui para frente confere quem chamou.
  const handle = ipcMain.handle.bind(ipcMain)
  ipcMain.handle = ((channel: string, listener: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown) =>
    handle(channel, (event, ...args) => {
      if (!trusted(event)) throw new Error('Chamada recusada: origem fora do app.')
      return listener(event, ...args)
    })) as typeof ipcMain.handle

  app.on('web-contents-created', (_event, contents) => guardContents(contents))

  void app.whenReady().then(() => {
    const ses = session.defaultSession
    ses.setPermissionRequestHandler((_wc, permission, callback) =>
      callback(ALLOWED_PERMISSIONS.has(permission)),
    )
    ses.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission))
    // Sem downloads disparados por página: arquivos são salvos pelo processo principal.
    ses.on('will-download', (event) => event.preventDefault())
  })
}
