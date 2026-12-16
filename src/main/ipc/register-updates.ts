import { ipcMain, type BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc'
import { releaseNotesUrl } from '../../shared/updates'
import type { AppContext } from '../app-context'
import { openExternalSafely } from '../security'
import { Updater } from '../updater'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

/** Atualização automática: a tela só lê o estado e pede ações; nenhum endereço vem dela. */
export function registerUpdatesIpc({ getWindow, ctx }: Deps): Updater {
  const updater = new Updater(ctx.appKv, (info) => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(IPC.updatesChanged, info)
  })

  ipcMain.handle(IPC.updatesInfo, () => updater.info())
  ipcMain.handle(IPC.updatesCheck, () => updater.check())
  ipcMain.handle(IPC.updatesInstall, () => updater.install())
  ipcMain.handle(IPC.updatesSetAuto, (_e, on: unknown) => updater.setAuto(on === true))
  ipcMain.handle(IPC.updatesOpenNotes, (_e, version: unknown) => {
    const url = typeof version === 'string' ? releaseNotesUrl(version) : null
    if (url) openExternalSafely(url)
  })

  void updater.start()
  return updater
}
