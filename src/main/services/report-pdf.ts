import { promises as fs } from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, ipcMain } from 'electron'
import { IPC } from '../../shared/ipc'

interface ReportPdfOptions {
  projectId: string
  month: string
  /** Onde gravar o PDF. */
  target: string
  /** Texto do rodapé (à esquerda); à direita vai "Página X de Y". */
  footer: string
}

const READY_TIMEOUT_MS = 20_000

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

/**
 * Gera o PDF do mês: abre a própria interface numa janela oculta, na tela de
 * relatório (mesmo componente da pré-visualização), espera ela avisar que
 * montou e pede ao Chromium para imprimir em A4.
 */
export async function exportReportPdf({ projectId, month, target, footer }: ReportPdfOptions): Promise<void> {
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  try {
    const ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => done(new Error('O relatório demorou demais para montar.')),
        READY_TIMEOUT_MS,
      )
      const onReady = (event: Electron.IpcMainEvent, error?: unknown): void => {
        if (event.sender !== win.webContents) return
        done(typeof error === 'string' && error ? new Error(error) : null)
      }
      const done = (error: Error | null): void => {
        clearTimeout(timer)
        ipcMain.removeListener(IPC.hoursReportReady, onReady)
        if (error) reject(error)
        else resolve()
      }
      ipcMain.on(IPC.hoursReportReady, onReady)
    })

    const hash = `report?${new URLSearchParams({ project: projectId, month }).toString()}`
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (!app.isPackaged && devUrl) await win.loadURL(`${devUrl}#${hash}`)
    else await win.loadFile(path.join(__dirname, '../renderer/index.html'), { hash })
    await ready

    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      // polegadas: ~14 mm nas laterais e no topo, ~18 mm embaixo para o rodapé
      margins: { top: 0.55, bottom: 0.7, left: 0.55, right: 0.55 },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;padding:0 14mm;font:8px Arial,sans-serif;color:#6b7280;display:flex;justify-content:space-between">' +
        `<span>${escapeHtml(footer)}</span>` +
        '<span>Página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>',
    })
    await fs.writeFile(target, pdf)
  } finally {
    if (!win.isDestroyed()) win.destroy()
  }
}
