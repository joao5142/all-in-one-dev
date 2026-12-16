import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { dateBr, isValidMonth, type McpInfo } from '../../shared/hours'
import { IPC } from '../../shared/ipc'
import type { AppContext } from '../app-context'
import { exportReportPdf } from '../services/report-pdf'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

const MCP_NAME = 'dev-suite-horas'

function assertString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value) throw new Error(`${label} inválido.`)
  return value
}

/** Onde fica o servidor MCP. No app instalado ele fica fora do .asar para o `node` conseguir abrir. */
function mcpServerPath(): string {
  const base = app.getAppPath().replace(/app\.asar$/, 'app.asar.unpacked')
  return path.join(base, 'out', 'mcp', 'horas-mcp.cjs')
}

/** Aspas só onde precisa (caminhos com espaço), para o comando ficar legível. */
const quote = (text: string): string => (/[\s"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text)

/** Canais das Horas. A validação dos dados fica no `HoursService` (a mesma usada pelo MCP). */
export function registerHoursIpc({ getWindow, ctx }: Deps): void {
  const { hours } = ctx

  ipcMain.handle(IPC.hoursConfig, () => hours.getConfig())
  ipcMain.handle(IPC.hoursSaveBranding, (_e, input) => hours.saveBranding(input))
  ipcMain.handle(IPC.hoursSaveProject, (_e, input) => hours.saveProject(input))
  ipcMain.handle(IPC.hoursRemoveProject, (_e, id) => hours.removeProject(assertString(id, 'Projeto')))
  ipcMain.handle(IPC.hoursMonths, (_e, id) => hours.listMonths(assertString(id, 'Projeto')))
  ipcMain.handle(IPC.hoursMonth, (_e, id, month) =>
    hours.getMonth(assertString(id, 'Projeto'), assertString(month, 'Mês')),
  )
  ipcMain.handle(IPC.hoursAddEntry, (_e, id, input) =>
    hours.addEntry(assertString(id, 'Projeto'), input, 'user'),
  )
  ipcMain.handle(IPC.hoursUpdateEntry, (_e, id, entryId, input) =>
    hours.updateEntry(assertString(id, 'Projeto'), assertString(entryId, 'Lançamento'), input, 'user'),
  )
  ipcMain.handle(IPC.hoursRemoveEntry, (_e, id, entryId) =>
    hours.removeEntry(assertString(id, 'Projeto'), assertString(entryId, 'Lançamento')),
  )

  ipcMain.handle(IPC.hoursExportPdf, async (_e, id, month) => {
    const projectId = assertString(id, 'Projeto')
    if (!isValidMonth(month)) throw new Error('Mês inválido.')
    const config = await hours.getConfig()
    const project = config.projects.find((p) => p.id === projectId)
    if (!project) throw new Error('Projeto não encontrado.')

    const { brand, email } = config.branding
    const fileName = `${brand} - ${project.name} - ${month}.pdf`.replace(/[<>:"/\\|?*]/g, ' ')
    const win = getWindow()
    const opts = {
      title: 'Salvar relatório do mês',
      defaultPath: path.join(app.getPath('documents'), fileName),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return null

    const today = new Date()
    const generated = dateBr(
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`,
    )
    await exportReportPdf({
      projectId,
      month,
      target: res.filePath,
      footer: [brand, email, `gerado em ${generated}`].filter(Boolean).join(' · '),
    })
    void shell.openPath(res.filePath)
    return res.filePath
  })

  ipcMain.handle(IPC.hoursMcpInfo, async (): Promise<McpInfo> => {
    const serverPath = mcpServerPath()
    const root = ctx.library.getRoot()
    const status = await hours.mcpStatus()
    const args = [serverPath, '--library', root]
    return {
      serverPath,
      available: existsSync(serverPath),
      desktopConfig: JSON.stringify({ mcpServers: { [MCP_NAME]: { command: 'node', args } } }, null, 2),
      codeCommand: `claude mcp add --scope user ${MCP_NAME} -- node ${args.map(quote).join(' ')}`,
      lastSeenAt: status.lastSeenAt,
      client: status.client,
    }
  })

  ipcMain.handle(IPC.hoursReveal, async (_e, id?: unknown) => {
    let dir = hours.dir()
    if (typeof id === 'string') {
      const project = (await hours.getConfig()).projects.find((p) => p.id === id)
      if (project) dir = hours.projectDir(project)
    }
    await fs.mkdir(dir, { recursive: true })
    await shell.openPath(dir)
  })
}
