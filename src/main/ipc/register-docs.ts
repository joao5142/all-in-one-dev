import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { app, dialog, ipcMain, type BrowserWindow } from 'electron'
import type { DocPdfInput } from '../../shared/docs'
import { fileNameFor } from '../../shared/docs'
import { IPC } from '../../shared/ipc'
import type { AppContext } from '../app-context'
import { importLegacyDocs } from '../services/docs-import'
import { exportDocPdf } from '../services/docs-pdf'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

const MAX_HTML = 60 * 1024 * 1024
const text = (value: unknown, max = 500): string => (typeof value === 'string' ? value.slice(0, max) : '')

function pdfInput(raw: unknown): DocPdfInput {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  if (typeof o.html !== 'string' || o.html.length > MAX_HTML) throw new Error('Documento inválido para PDF.')
  return {
    title: text(o.title),
    type: text(o.type, 80),
    typeLabel: text(o.typeLabel, 40),
    status: text(o.status, 40),
    author: text(o.author, 200),
    created: text(o.created, 40),
    updated: typeof o.updated === 'number' && Number.isFinite(o.updated) ? o.updated : 0,
    tags: Array.isArray(o.tags) ? o.tags.slice(0, 40).map((t) => text(t, 60)) : [],
    html: o.html,
  }
}

/** Onde o Tech Lead Docs guardava os modelos do usuário (pasta de dados do app antigo). */
function legacyCustomTypes(): string | undefined {
  const base = app.getPath('appData')
  return ['tech-lead-docs', 'Tech Lead Docs', 'TechLeadDocs']
    .map((name) => path.join(base, name, 'custom-types.json'))
    .find((file) => existsSync(file))
}

export function registerDocsIpc({ getWindow, ctx }: Deps): void {
  ipcMain.handle(IPC.docsExportPdf, async (_e, raw) => {
    const doc = pdfInput(raw)
    const win = getWindow()
    const opts = {
      title: 'Exportar PDF',
      defaultPath: path.join(app.getPath('documents'), `${fileNameFor(doc.title)}.pdf`),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return null
    await exportDocPdf(doc, res.filePath)
    return res.filePath
  })

  ipcMain.handle(IPC.docsImportLegacy, async () => {
    const win = getWindow()
    const usual = path.join(os.homedir(), 'TechLeadDocs')
    const opts = {
      title: 'Pasta do Tech Lead Docs (só leitura)',
      defaultPath: existsSync(usual) ? usual : os.homedir(),
      properties: ['openDirectory' as const],
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    if (res.canceled || !res.filePaths[0]) return null
    return importLegacyDocs(ctx.library, res.filePaths[0], legacyCustomTypes())
  })
}
