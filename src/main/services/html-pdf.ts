import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BrowserWindow } from 'electron'

/** Margens da página, em polegadas. */
export interface PdfMargins {
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * Imprime uma página HTML pronta em A4, numa janela oculta e SEM JavaScript,
 * e grava o PDF em `target`. A página deve trazer tudo embutido (CSS e imagens
 * `data:`): ela não lê o disco nem a rede.
 */
export async function printHtmlToPdf(html: string, target: string, margins: PdfMargins): Promise<void> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'devsuite-pdf-'))
  const page = path.join(dir, 'pagina.html')
  const win = new BrowserWindow({
    show: false,
    width: 900,
    height: 1200,
    webPreferences: { javascript: false, contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  try {
    // Arquivo temporário em vez de data: URL: imagens embutidas passam do limite de tamanho de URL.
    await fs.writeFile(page, html, 'utf8')
    await win.loadFile(page)
    await new Promise((resolve) => setTimeout(resolve, 200))
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      margins: { ...margins },
    })
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, pdf)
  } finally {
    if (!win.isDestroyed()) win.destroy()
    await fs.rm(dir, { recursive: true, force: true })
  }
}
