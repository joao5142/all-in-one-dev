import path from 'node:path'
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { IPC } from '../../shared/ipc'
import { normalizeProposals, proposalFileName } from '../../shared/proposals'
import type { AppContext } from '../app-context'
import { printHtmlToPdf } from '../services/html-pdf'
import { buildProposalHtml } from '../services/proposals-pdf'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

const MARGINS = { top: 0.6, bottom: 0.6, left: 0.65, right: 0.65 }

/** Canais das Propostas. Os dados são conferidos de novo aqui (`normalizeProposals`). */
export function registerProposalsIpc({ getWindow, ctx }: Deps): void {
  const { proposals, hours } = ctx
  proposals.onExternalChange = () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(IPC.proposalsChanged)
  }

  const one = (raw: unknown) => {
    const p = normalizeProposals({ proposals: [raw] }).proposals[0]
    if (!p) throw new Error('Proposta inválida.')
    return p
  }

  ipcMain.handle(IPC.proposalsLoad, () => proposals.loadForUi())
  ipcMain.handle(IPC.proposalsSave, (_e, raw) => proposals.save(raw))

  ipcMain.handle(IPC.proposalsExportPdf, async (_e, raw) => {
    const p = one(raw)
    const win = getWindow()
    const opts = {
      title: 'Exportar proposta em PDF',
      defaultPath: path.join(app.getPath('documents'), `${proposalFileName(p)}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return null
    await printHtmlToPdf(buildProposalHtml(p, (await hours.getConfig()).branding), res.filePath, MARGINS)
    return res.filePath
  })

  // Cópia guardada na biblioteca quando a proposta é aprovada: fica no backup, como o cliente viu.
  ipcMain.handle(IPC.proposalsArchivePdf, async (_e, raw) => {
    const p = one(raw)
    const [abs, rel] = proposals.approvedPdfPath(p)
    await printHtmlToPdf(buildProposalHtml(p, (await hours.getConfig()).branding), abs, MARGINS)
    return rel
  })

  ipcMain.handle(IPC.proposalsReveal, (_e, rel) => {
    const base = proposals.dir()
    const target = typeof rel === 'string' && rel ? path.resolve(base, rel) : base
    if (target !== base && !target.startsWith(base + path.sep))
      throw new Error('Caminho fora da pasta Propostas.')
    if (target === base) return void shell.openPath(base)
    shell.showItemInFolder(target)
  })
}
