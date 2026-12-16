import { ipcMain } from 'electron'
import type { HttpSendInput } from '../../shared/http'
import { IPC } from '../../shared/ipc'
import { readAppEnv } from '../services/app-env'
import { sendHttp } from '../services/http-service'

const APP_SECRETS = /^OPENROUTER_/i

/**
 * Cliente HTTP. A requisição sai do processo principal: é ele que lê os
 * segredos do .env do app na hora de enviar, e a interface só recebe a
 * resposta, já sem esses valores. As chaves do próprio app (OPENROUTER_*)
 * não podem ser usadas aqui.
 */
export function registerHttpIpc(): void {
  ipcMain.handle(IPC.httpSend, async (_e, input: HttpSendInput) => {
    const env = await readAppEnv()
    return sendHttp(input, (name) => env[name])
  })

  ipcMain.handle(IPC.httpSecretNames, async () =>
    Object.keys(await readAppEnv())
      .filter((name) => !APP_SECRETS.test(name))
      .sort(),
  )
}
