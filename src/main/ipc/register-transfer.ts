import path from 'node:path'
import { app, clipboard, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc'
import { TransferService } from '../services/transfer/transfer-service'
import { allowInFirewall, readFirewall } from '../services/transfer/windows-firewall'

interface Deps {
  getWindow: () => BrowserWindow | null
}

const text = (v: unknown): string => {
  if (typeof v !== 'string' || v.length > 64) throw new Error('Pedido inválido.')
  return v
}

/** Transferir: a rede só fica aberta enquanto o link estiver aberto; fecha com o app. */
export function registerTransferIpc({ getWindow }: Deps): void {
  const service = new TransferService({
    folder: () => path.join(app.getPath('downloads'), 'All in One Dev'),
    firewall: { read: () => readFirewall(), allow: () => allowInFirewall() },
    onChange: (state) => {
      const win = getWindow()
      if (win && !win.isDestroyed()) win.webContents.send(IPC.transferEvent, state)
    },
  })
  app.on('before-quit', () => service.stop())

  ipcMain.handle(IPC.transferState, () => service.state())
  ipcMain.handle(IPC.transferStart, () => service.start())
  ipcMain.handle(IPC.transferStop, () => service.stop())
  ipcMain.handle(IPC.transferFirewall, () => service.checkFirewall())
  ipcMain.handle(IPC.transferAllow, () => service.allowFirewall())
  ipcMain.handle(IPC.transferPick, async () => {
    const options = {
      title: 'Escolher arquivos para enviar',
      properties: ['openFile' as const, 'multiSelections' as const],
    }
    const win = getWindow()
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    return result.canceled ? { added: 0, skipped: [] } : service.addPaths(result.filePaths)
  })
  // Os caminhos vêm do preload, só de arquivos que o usuário arrastou ou colou de verdade.
  ipcMain.handle(IPC.transferDrop, (_e, paths) => {
    if (!Array.isArray(paths) || paths.length > 1000) throw new Error('Pedido inválido.')
    return service.addPaths(paths.filter((p): p is string => typeof p === 'string' && path.isAbsolute(p)))
  })
  ipcMain.handle(IPC.transferRemove, (_e, id) => service.removeFile(text(id)))
  ipcMain.handle(IPC.transferAnswer, (_e, id, accept) => service.answer(text(id), accept === true))
  ipcMain.handle(IPC.transferClear, () => service.clearHistory())
  ipcMain.handle(IPC.transferCopy, () => {
    const { url } = service.state()
    if (url) clipboard.writeText(url)
  })
  ipcMain.handle(IPC.transferFolder, async () => {
    const { folder } = service.state()
    const { mkdir } = await import('node:fs/promises')
    await mkdir(folder, { recursive: true })
    await shell.openPath(folder)
  })
}
