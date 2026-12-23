import { promises as fs } from 'node:fs'
import { resolveMx } from 'node:dns/promises'
import path from 'node:path'
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { guessServer, isEmailAddress, type EmailAccountInput } from '../../shared/email'
import { IPC } from '../../shared/ipc'
import type { AppContext } from '../app-context'
import { EmailAccounts } from '../services/email/email-accounts'
import { EmailService } from '../services/email/email-service'
import { electronCipher } from '../system-cipher'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

const APP_PASSWORDS = 'https://myaccount.google.com/apppasswords'

function input(v: unknown): EmailAccountInput {
  if (!v || typeof v !== 'object') throw new Error('Conta inválida.')
  return v as EmailAccountInput
}

/** E-mail: contas com a senha no cofre do sistema e leitura por IMAP. O assistente não usa nada daqui. */
export function registerEmailIpc({ getWindow, ctx }: Deps): void {
  const accounts = new EmailAccounts(ctx.appKv, electronCipher)
  const service = new EmailService(accounts)
  app.on('before-quit', () => service.close())

  ipcMain.handle(IPC.emailAccounts, () => accounts.list())
  ipcMain.handle(IPC.emailGuess, async (_e, email) => {
    if (typeof email !== 'string' || !isEmailAddress(email)) return null
    const mx = await Promise.race([
      resolveMx(email.split('@')[1]!).catch(() => []),
      new Promise<[]>((r) => setTimeout(() => r([]), 4000)),
    ])
    return guessServer(
      email,
      [...mx].sort((a, b) => a.priority - b.priority).map((m) => m.exchange),
    )
  })
  ipcMain.handle(IPC.emailTest, (_e, v) => service.test(input(v)))
  ipcMain.handle(IPC.emailSave, async (_e, v) => {
    const saved = await accounts.save(input(v))
    service.forget(saved.account.id)
    return saved
  })
  ipcMain.handle(IPC.emailRemove, async (_e, id) => {
    const { id: known } = await accounts.get(id)
    await accounts.remove(known)
    service.forget(known)
  })
  ipcMain.handle(IPC.emailList, (_e, options) =>
    service.list(options && typeof options === 'object' ? options : {}),
  )
  ipcMain.handle(IPC.emailRead, (_e, accountId, uid) => service.read(accountId, uid))
  ipcMain.handle(IPC.emailHistory, (_e, accountId, address) => service.history(accountId, address))
  ipcMain.handle(IPC.emailSaveAttachment, async (_e, accountId, uid, index) => {
    const { name, data } = await service.attachment(accountId, uid, index)
    const options = { title: 'Salvar anexo', defaultPath: path.join(app.getPath('downloads'), name) }
    const win = getWindow()
    const result = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return null
    await fs.writeFile(result.filePath, data)
    // O Windows avisa antes de abrir um programa que veio de fora.
    if (process.platform === 'win32')
      await fs
        .writeFile(`${result.filePath}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n')
        .catch(() => undefined)
    return result.filePath
  })
  ipcMain.handle(IPC.emailAppPasswords, () => shell.openExternal(APP_PASSWORDS))
}
