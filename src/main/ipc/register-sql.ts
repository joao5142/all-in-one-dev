import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import { app, dialog, ipcMain, safeStorage, type BrowserWindow } from 'electron'
import type { AssistantEvent, ChatTurn } from '../../shared/assistant'
import { IPC, type SqlHistoryFilter, type SqlRunResult } from '../../shared/ipc'
import {
  DEFAULT_SQL_MODEL,
  SQLITE_EXTENSIONS,
  VERSION_SQL,
  databaseLabel,
  type SqlAgentStatus,
  type SqlCell,
  type SqlConnectionInput,
} from '../../shared/sql'
import { EXPORT_FORMATS, EXPORT_MAX_CELLS, exportResult, isExportFormat } from '../../shared/sql-export'
import type { AppContext } from '../app-context'
import { openRouterEnv } from '../services/app-env'
import { createAssistantModel, runAssistant } from '../services/assistant-service'
import { buildSqlInstructions, createSqlAgentTools } from '../services/sql/sql-agent'
import { SqlConnections, type Cipher } from '../services/sql/sql-connections'
import { describeDbError, openDriver } from '../services/sql/sql-driver'
import { SqlHistory } from '../services/sql/sql-history'
import { SqlRunner } from '../services/sql/sql-runner'
import { snapshotSchema } from '../services/sql/sql-schema-snapshot'
import { SqlSessions } from '../services/sql/sql-sessions'
import { setSqliteSpawn } from '../services/sql/sqlite-driver'
import { spawnSqliteProcess } from '../sqlite-process'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

/** Cofre do sistema (DPAPI no Windows). No Linux sem chaveiro o Electron usaria chave fixa: não serve. */
const electronCipher: Cipher = {
  available: () =>
    safeStorage.isEncryptionAvailable() &&
    !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend?.() === 'basic_text'),
  encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
  decrypt: (data) => safeStorage.decryptString(Buffer.from(data, 'base64')),
}

const text = (v: unknown, what: string): string => {
  if (typeof v !== 'string') throw new Error(`${what} inválido.`)
  return v
}
const optionalText = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

const isCell = (v: unknown): v is SqlCell =>
  v === null ||
  typeof v === 'string' ||
  typeof v === 'boolean' ||
  (typeof v === 'number' && Number.isFinite(v))

/** Confere o resultado que veio da tela antes de gravar (formato e tamanho). */
function checkExport(v: unknown): { columns: { name: string }[]; rows: SqlCell[][] } {
  const r = v as { columns?: unknown; rows?: unknown } | null
  if (!r || !Array.isArray(r.columns) || !Array.isArray(r.rows)) throw new Error('Resultado inválido.')
  const columns = r.columns.map((c) => ({
    name: text((c as { name?: unknown })?.name, 'Coluna').slice(0, 200),
  }))
  if (columns.length === 0 || columns.length > 2000) throw new Error('Resultado inválido.')
  if (columns.length * r.rows.length > EXPORT_MAX_CELLS)
    throw new Error('Resultado grande demais para exportar.')
  const rows = r.rows.map((row) => {
    if (!Array.isArray(row) || row.length > columns.length || !row.every(isCell))
      throw new Error('Resultado inválido.')
    return row as SqlCell[]
  })
  return { columns, rows }
}

/** Nome sugerido sem caracteres que o Windows recusa nem caminhos. */
const safeFileName = (s: string): string =>
  s
    // eslint-disable-next-line no-control-regex -- tira caracteres de controle de propósito
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)

export interface SqlRuntime {
  /** Ao fechar o app: desfaz as prévias abertas e fecha as sessões. */
  shutdown: () => Promise<void>
}

/**
 * IPC do cliente SQL: só confere os argumentos e repassa. As regras ficam em
 * services/sql (SqlRunner, conexões, sessões, histórico e o agente).
 */
export function registerSqlIpc({ getWindow, ctx }: Deps): SqlRuntime {
  setSqliteSpawn(spawnSqliteProcess)
  const connections = new SqlConnections(ctx.appKv, electronCipher)
  const sessions = new SqlSessions(connections)
  const history = new SqlHistory(() => path.join(app.getPath('userData'), 'data'))
  const send = (channel: string, payload: unknown): void => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
  }
  const runner = new SqlRunner({
    connections,
    sessions,
    history,
    onPendingExpired: (pendingId) => send(IPC.sqlPendingEnded, { pendingId, outcome: 'expirou' }),
  })
  const agents = new Map<string, AbortController>()

  // ---------- conexões
  ipcMain.handle(IPC.sqlList, async () => ({
    connections: await connections.list(),
    secure: connections.secureStorage(),
  }))
  ipcMain.handle(IPC.sqlSave, (_e, input: SqlConnectionInput) => runner.save(input))
  ipcMain.handle(IPC.sqlRemove, (_e, id) => runner.remove(text(id, 'Conexão')))
  // Testa o que está no formulário, sem salvar. Senha vazia = a guardada.
  ipcMain.handle(IPC.sqlTest, async (_e, input: SqlConnectionInput) => {
    const { password, ...rest } = input
    const stored = input.id ? await connections.password(input.id).catch(() => null) : null
    const pass = typeof password === 'string' && password ? password : stored
    const conn = { ...rest, id: input.id ?? 'teste', hasPassword: Boolean(pass) }
    const started = Date.now()
    try {
      const d = await openDriver(conn, pass)
      try {
        const r = await d.run([VERSION_SQL[conn.engine] ?? VERSION_SQL.mysql], {
          readOnly: true,
          maxRows: 1,
          timeoutMs: 10_000,
        })
        const version = String(r.rows[0]?.[0] ?? '').split(' on ')[0]
        return { ms: Date.now() - started, version: version.slice(0, 60) }
      } finally {
        await d.close()
      }
    } catch (err) {
      // eslint-disable-next-line preserve-caught-error -- sem `cause` de propósito: o erro original pode trazer a senha; só sai a mensagem limpa
      throw new Error(describeDbError(err, pass))
    }
  })
  ipcMain.handle(IPC.sqlPickCa, async () => {
    const win = getWindow()
    const opts = {
      title: 'Certificado da autoridade (CA)',
      properties: ['openFile' as const],
      filters: [
        { name: 'Certificado', extensions: ['pem', 'crt', 'cer'] },
        { name: 'Todos', extensions: ['*'] },
      ],
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  ipcMain.handle(IPC.sqlPickSqlite, async () => {
    const win = getWindow()
    const opts = {
      title: 'Arquivo do banco SQLite',
      properties: ['openFile' as const],
      filters: [{ name: 'Banco SQLite', extensions: SQLITE_EXTENSIONS }],
    }
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : (r.filePaths[0] ?? null)
  })

  // ---------- schema
  ipcMain.handle(IPC.sqlDatabases, async (_e, id) =>
    sessions.with(await connections.get(text(id, 'Conexão')), null, (d) => d.databases()),
  )
  ipcMain.handle(IPC.sqlTables, async (_e, id, database) =>
    sessions.with(await connections.get(text(id, 'Conexão')), optionalText(database), (d) => d.tables()),
  )
  ipcMain.handle(IPC.sqlSchema, async (_e, id, database) => {
    const conn = await connections.get(text(id, 'Conexão'))
    const db = optionalText(database)
    return sessions.with(conn, db, (d) => snapshotSchema(d, conn.engine, db ?? databaseLabel(conn)))
  })
  ipcMain.handle(IPC.sqlExport, async (_e, format, result, suggestedName) => {
    if (!isExportFormat(format)) throw new Error('Formato inválido.')
    const data = checkExport(result)
    const ext = EXPORT_FORMATS.find((f) => f.id === format)!.ext
    const base = safeFileName(typeof suggestedName === 'string' ? suggestedName : '') || 'resultado'
    const win = getWindow()
    const opts = {
      title: 'Exportar resultado',
      defaultPath: path.join(app.getPath('downloads'), `${base}.${ext}`),
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    }
    const r = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (r.canceled || !r.filePath) return null
    // Sempre com a extensão do formato: nunca grava um executável por engano.
    const file = r.filePath.toLowerCase().endsWith(`.${ext}`) ? r.filePath : `${r.filePath}.${ext}`
    await writeFile(file, exportResult(data, format))
    return file
  })
  ipcMain.handle(IPC.sqlColumns, async (_e, id, database, table) =>
    sessions.with(await connections.get(text(id, 'Conexão')), optionalText(database), (d) =>
      d.columns(text(table, 'Tabela')),
    ),
  )

  // ---------- executar
  ipcMain.handle(
    IPC.sqlRun,
    (_e, runId, id, database, sql, opts: { locked?: boolean; confirmed?: boolean }): Promise<SqlRunResult> =>
      runner.run(text(runId, 'Execução'), text(id, 'Conexão'), optionalText(database), text(sql, 'SQL'), {
        locked: opts?.locked !== false,
        confirmed: opts?.confirmed === true,
      }),
  )
  ipcMain.handle(IPC.sqlFinish, (_e, pendingId, action) =>
    runner.finish(text(pendingId, 'Prévia'), action === 'commit' ? 'commit' : 'rollback'),
  )
  ipcMain.handle(IPC.sqlCancel, (_e, runId) => runner.cancel(text(runId, 'Execução')))

  // ---------- histórico
  ipcMain.handle(IPC.sqlHistory, (_e, filter: SqlHistoryFilter) =>
    runner.history({
      connId: optionalText(filter?.connId),
      who: filter?.who === 'voce' || filter?.who === 'agente' ? filter.who : null,
      kinds: Array.isArray(filter?.kinds) ? filter.kinds : null,
      query: optionalText(filter?.query),
      limit: Math.min(2000, Math.max(1, Number(filter?.limit) || 500)),
    }),
  )
  ipcMain.handle(IPC.sqlHistoryClear, () => runner.clearHistory())
  ipcMain.handle(IPC.sqlHistoryLog, (_e, id, database, note) =>
    runner.logLock(text(id, 'Conexão'), optionalText(database), text(note, 'Evento')),
  )

  // ---------- agente SQL
  ipcMain.handle(IPC.sqlAgentStatus, async (): Promise<SqlAgentStatus> => {
    const env = await openRouterEnv()
    return {
      hasKey: Boolean(env.key),
      model: env.sqlModel ?? DEFAULT_SQL_MODEL,
      fromEnv: Boolean(env.sqlModel),
    }
  })

  ipcMain.handle(IPC.sqlAgentSend, async (_e, chatId, id, database, turns, editorSql) => {
    if (typeof chatId !== 'string' || !Array.isArray(turns)) throw new Error('Pedido inválido.')
    if (agents.has(chatId)) throw new Error('O agente ainda está respondendo.')
    const conn = await connections.get(text(id, 'Conexão'))
    if (conn.agent === 'none') throw new Error('O agente está desligado nesta conexão (Editar conexão).')
    const env = await openRouterEnv()
    if (!env.key) throw new Error('Defina OPENROUTER_API_KEY no arquivo .env (Assistente → Abrir .env).')
    const db = optionalText(database) ?? conn.database
    const clean = (turns as ChatTurn[]).filter(
      (t) => (t?.role === 'user' || t?.role === 'assistant') && typeof t.text === 'string',
    )
    void runner.logQuestion(conn, db, clean.at(-1)?.text ?? '')
    const emit = (event: AssistantEvent): void => send(IPC.sqlAgentEvent, { chatId, event })
    const controller = new AbortController()
    agents.set(chatId, controller)
    const now = new Date()
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    void runAssistant({
      // Sempre com zero data retention: os dados do banco só vão para provedores que não guardam nada.
      model: createAssistantModel({
        apiKey: env.key,
        model: env.sqlModel ?? DEFAULT_SQL_MODEL,
        baseURL: env.baseURL,
        zdr: true,
      }),
      turns: clean,
      tools: createSqlAgentTools({
        conn,
        withDriver: (task) => sessions.with(conn, db, task),
        onActivity: (activity) => {
          emit({ type: 'activity', activity })
          runner.logAgentStep(conn, db, activity)
        },
      }),
      instructions: buildSqlInstructions(conn, db, today, typeof editorSql === 'string' ? editorSql : ''),
      signal: controller.signal,
      emit,
    }).finally(() => agents.delete(chatId))
  })
  ipcMain.handle(IPC.sqlAgentStop, (_e, chatId) => {
    if (typeof chatId === 'string') agents.get(chatId)?.abort()
  })

  return { shutdown: () => runner.shutdown() }
}
