import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  RELOCK_IDLE_MS,
  canWrapWithLimit,
  databaseLabel,
  lexSql,
  type SchemaColumn,
  type SchemaTable,
  type SqlConnection,
  type SqlConnectionInput,
  type SqlResult,
} from '@shared/sql'
import { confirm, prompt } from '@/components/ui/dialogs'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'

export interface SqlTab {
  id: string
  connId: string
  database: string
  title: string
  sql: string
  /** Cadeado fechado: só leitura. */
  locked: boolean
  /** Consulta salva na biblioteca (SQL/<projeto>/<nome>.sql) e o texto da última gravação. */
  savedPath?: string
  savedSql?: string
}

export interface TabRun {
  running: boolean
  runId: string | null
  result: SqlResult | null
  /** A consulta alterou dados (o cadeado estava aberto). */
  wrote: boolean
  error: string | null
  /** Texto que rodou, para o cabeçalho do resultado. */
  sql: string
  /** Alteração rodando numa transação aberta, esperando confirmar ou desfazer. */
  pending: { pendingId: string; expiresAt: number; noWhere: boolean; affected: number } | null
  /** Aviso depois de decidir: "Confirmado", "Desfeito", "Desfeito sozinho". */
  notice: string | null
  /** Plano de execução (EXPLAIN) da consulta, pedido na aba "Plano". */
  plan: { running: boolean; result: SqlResult | null; error: string | null; sql: string } | null
}

interface SqlState {
  connections: SqlConnection[]
  /** A senha vai para o cofre do sistema (DPAPI no Windows). */
  secure: boolean
  loaded: boolean
  tabs: SqlTab[]
  activeTab: string | null
  runs: Record<string, TabRun>
  /** Cache do schema: "conexão|banco" → tabelas; "conexão|banco|tabela" → colunas. */
  tables: Record<string, SchemaTable[] | 'loading' | { error: string }>
  columns: Record<string, SchemaColumn[] | 'loading'>
  databases: Record<string, string[]>
  load: () => Promise<void>
  save: (input: SqlConnectionInput) => Promise<SqlConnection | null>
  remove: (id: string) => Promise<void>
  openTab: (conn: SqlConnection, sql?: string, database?: string, opts?: { locked?: boolean }) => void
  closeTab: (id: string) => void
  setActive: (id: string) => void
  updateTab: (id: string, change: Partial<SqlTab>) => void
  run: (tabId: string, sql: string) => Promise<void>
  /** Plano de execução da última consulta de leitura do texto (sem rodar a consulta). */
  plan: (tabId: string, sql: string) => Promise<void>
  cancel: (tabId: string) => Promise<void>
  /** Confirma ou desfaz a alteração em prévia da aba. */
  finish: (tabId: string, action: 'commit' | 'rollback') => Promise<void>
  setLocked: (tabId: string, locked: boolean, why?: string) => void
  /** Tranca de novo as abas de homologação/produção paradas há mais de 10 min. */
  relockIdle: () => void
  loadTables: (connId: string, database: string, force?: boolean) => Promise<void>
  loadColumns: (connId: string, database: string, table: string) => Promise<SchemaColumn[] | null>
  loadDatabases: (connId: string) => Promise<void>
}

export const schemaKey = (...parts: string[]): string => parts.join('|')

const EMPTY_RUN: TabRun = {
  running: false,
  runId: null,
  result: null,
  wrote: false,
  error: null,
  sql: '',
  pending: null,
  notice: null,
  plan: null,
}

/** Último uso de cada aba (só na memória): para trancar de novo depois de um tempo parada. */
const lastUse = new Map<string, number>()
const touch = (tabId: string): void => void lastUse.set(tabId, Date.now())

/**
 * Cliente SQL na tela: conexões (sem senha: ela fica no processo principal),
 * abas com o SQL de cada uma (lembradas entre aberturas) e os resultados.
 */
export const useSql = create<SqlState>()(
  persist(
    (set, get) => {
      const setRun = (tabId: string, change: Partial<TabRun>): void => {
        set({ runs: { ...get().runs, [tabId]: { ...(get().runs[tabId] ?? EMPTY_RUN), ...change } } })
      }

      return {
        connections: [],
        secure: true,
        loaded: false,
        tabs: [],
        activeTab: null,
        runs: {},
        tables: {},
        columns: {},
        databases: {},

        load: async () => {
          try {
            const { connections, secure } = await api.sql.list()
            set({ connections, secure, loaded: true })
            // Abas de conexões apagadas em outro lugar somem.
            const ids = new Set(connections.map((c) => c.id))
            const byId = new Map(connections.map((c) => [c.id, c]))
            // Ao abrir o app, abas de conexões "só leitura por padrão" voltam trancadas.
            const tabs = get()
              .tabs.filter((t) => ids.has(t.connId))
              .map((t) => (!t.locked && byId.get(t.connId)?.lockByDefault ? { ...t, locked: true } : t))
            if (tabs.some((t, i) => t.locked !== get().tabs[i]?.locked)) set({ tabs })
            if (tabs.length !== get().tabs.length)
              set({
                tabs,
                activeTab: tabs.some((t) => t.id === get().activeTab)
                  ? get().activeTab
                  : (tabs[0]?.id ?? null),
              })
          } catch (err) {
            set({ loaded: true })
            toast.error(errorMessage(err))
          }
        },

        save: async (input) => {
          try {
            const { connection, secure } = await api.sql.save(input)
            const others = get().connections.filter((c) => c.id !== connection.id)
            set({ connections: [...others, connection], secure })
            // O schema pode ter mudado (outro banco, outro usuário).
            const drop = <T>(cache: Record<string, T>): Record<string, T> =>
              Object.fromEntries(Object.entries(cache).filter(([k]) => !k.startsWith(connection.id + '|')))
            set({ tables: drop(get().tables), columns: drop(get().columns) })
            if (!secure && input.password)
              toast.info('Sem cofre do sistema neste computador: a senha vale só até fechar o app.')
            return connection
          } catch (err) {
            toast.error(errorMessage(err))
            return null
          }
        },

        remove: async (id) => {
          const conn = get().connections.find((c) => c.id === id)
          if (!conn) return
          const ok = await confirm({
            title: 'Apagar conexão',
            message: `Apagar “${conn.project} · ${conn.database || conn.host}” e a senha guardada? As abas dela fecham.`,
            confirmLabel: 'Apagar',
            danger: true,
          })
          if (!ok) return
          try {
            await api.sql.remove(id)
            const tabs = get().tabs.filter((t) => t.connId !== id)
            set({
              connections: get().connections.filter((c) => c.id !== id),
              tabs,
              activeTab: tabs.some((t) => t.id === get().activeTab) ? get().activeTab : (tabs[0]?.id ?? null),
            })
          } catch (err) {
            toast.error(errorMessage(err))
          }
        },

        openTab: (conn, sql = '', database, opts) => {
          const db = database ?? conn.database
          const same = get().tabs.filter((t) => t.connId === conn.id)
          const tab: SqlTab = {
            id: uid('t'),
            connId: conn.id,
            database: db,
            title: `${(conn.engine === 'sqlite' ? databaseLabel(conn) : db) || conn.project}${same.length ? ` ${same.length + 1}` : ''}`,
            sql,
            // SQL vindo do agente ou do histórico abre sempre só leitura: alterar é decisão sua.
            locked: opts?.locked ?? conn.lockByDefault,
          }
          set({ tabs: [...get().tabs, tab], activeTab: tab.id })
        },
        closeTab: (id) => {
          // Fechar com alteração em prévia: desfaz.
          if (get().runs[id]?.pending) void get().finish(id, 'rollback')
          const tabs = get().tabs
          const i = tabs.findIndex((t) => t.id === id)
          const rest = tabs.filter((t) => t.id !== id)
          const runs = { ...get().runs }
          delete runs[id]
          set({
            tabs: rest,
            runs,
            activeTab: get().activeTab === id ? (rest[Math.max(0, i - 1)]?.id ?? null) : get().activeTab,
          })
        },
        setActive: (id) => set({ activeTab: id }),
        updateTab: (id, change) =>
          set({ tabs: get().tabs.map((t) => (t.id === id ? { ...t, ...change } : t)) }),

        plan: async (tabId, sql) => {
          const tab = get().tabs.find((t) => t.id === tabId)
          const conn = get().connections.find((c) => c.id === tab?.connId)
          if (!tab || !conn) return
          const statements = lexSql(sql, conn.engine).statements
          const last = statements[statements.length - 1] ?? ''
          if (!last || !canWrapWithLimit(last, conn.engine)) {
            setRun(tabId, {
              plan: {
                running: false,
                result: null,
                error: 'O plano vale para consultas de leitura (SELECT ou WITH).',
                sql: last,
              },
            })
            return
          }
          // Só EXPLAIN, nunca ANALYZE: o plano não roda a consulta.
          const explain = `${conn.engine === 'sqlite' ? 'EXPLAIN QUERY PLAN' : 'EXPLAIN'} ${last}`
          setRun(tabId, { plan: { running: true, result: null, error: null, sql: last } })
          try {
            const out = await api.sql.run(uid('r'), tab.connId, tab.database, explain, { locked: true })
            setRun(tabId, {
              plan: {
                running: false,
                result: out.kind === 'result' ? out.result : null,
                error: out.kind === 'result' ? null : 'O banco não devolveu um plano.',
                sql: last,
              },
            })
          } catch (err) {
            setRun(tabId, { plan: { running: false, result: null, error: errorMessage(err), sql: last } })
          }
        },
        run: async (tabId, sql) => {
          const tab = get().tabs.find((t) => t.id === tabId)
          const current = get().runs[tabId]
          if (!tab || !sql.trim() || current?.running) return
          if (current?.pending) {
            toast.info('Antes, confirme ou desfaça a alteração em prévia.')
            return
          }
          touch(tabId)
          const runId = uid('r')
          setRun(tabId, { running: true, runId, error: null, notice: null, sql })
          try {
            let out = await api.sql.run(runId, tab.connId, tab.database, sql, { locked: tab.locked })
            if (out.kind === 'confirm') {
              const isTyped = (v: string): boolean =>
                ['produção', 'producao'].includes(v.trim().toLowerCase())
              const undo = out.irreversible
                ? ' Não dá para desfazer: o banco grava na hora.'
                : ' Você vê quantas linhas mudariam antes de confirmar.'
              const ok = out.typed
                ? (await prompt({
                    title: `Alterar dados em produção · ${out.project}`,
                    label: `Esta consulta ${out.reason} no banco de PRODUÇÃO.${undo} Para continuar, digite produção.`,
                    confirmLabel: 'Rodar em produção',
                    validate: (v) => (isTyped(v) ? null : 'Digite produção para confirmar.'),
                  })) !== null
                : await confirm({
                    title: out.irreversible ? 'Não dá para desfazer' : 'Alterar dados em homologação',
                    message: `Esta consulta ${out.reason}${out.env === 'staging' ? ` no banco de homologação de “${out.project}”` : ''}.${undo} Rodar mesmo assim?`,
                    confirmLabel: 'Rodar',
                    danger: true,
                  })
              if (!ok) {
                setRun(tabId, { running: false, runId: null })
                return
              }
              out = await api.sql.run(runId, tab.connId, tab.database, sql, {
                locked: false,
                confirmed: true,
              })
            }
            if (out.kind === 'preview') {
              setRun(tabId, {
                running: false,
                runId: null,
                result: out.result,
                wrote: false,
                error: null,
                pending: {
                  pendingId: out.pendingId,
                  expiresAt: out.expiresAt,
                  noWhere: out.noWhere,
                  affected: out.result.affected ?? 0,
                },
              })
              return
            }
            if (out.kind !== 'result') return
            setRun(tabId, { running: false, runId: null, result: out.result, wrote: out.wrote, error: null })
          } catch (err) {
            // Cancelar fecha a sessão: a mensagem do banco vira "cancelada".
            const cancelled = get().runs[tabId]?.runId === null
            setRun(tabId, {
              running: false,
              runId: null,
              result: null,
              error: cancelled ? 'Consulta cancelada (o banco foi avisado para parar).' : errorMessage(err),
            })
          }
        },
        finish: async (tabId, action) => {
          const p = get().runs[tabId]?.pending
          if (!p) return
          touch(tabId)
          try {
            await api.sql.finish(p.pendingId, action)
            const n = p.affected
            setRun(tabId, {
              pending: null,
              wrote: action === 'commit',
              notice:
                action === 'commit'
                  ? `Confirmado: ${n} ${n === 1 ? 'linha alterada' : 'linhas alteradas'}.`
                  : 'Desfeito: nada foi gravado.',
            })
            // Em produção, cada alteração confirmada tranca a aba de novo.
            const tab = get().tabs.find((t) => t.id === tabId)
            const conn = get().connections.find((c) => c.id === tab?.connId)
            if (action === 'commit' && tab && conn?.env === 'prod' && !tab.locked)
              get().setLocked(tabId, true, 'cadeado fechado depois de confirmar em produção')
          } catch (err) {
            setRun(tabId, { pending: null, notice: null, error: errorMessage(err) })
          }
        },
        setLocked: (tabId, locked, why) => {
          const tab = get().tabs.find((t) => t.id === tabId)
          if (!tab || tab.locked === locked) return
          touch(tabId)
          set({ tabs: get().tabs.map((t) => (t.id === tabId ? { ...t, locked } : t)) })
          void api.sql
            .logLock(tab.connId, tab.database, why ?? (locked ? 'cadeado fechado' : 'cadeado aberto'))
            .catch(() => undefined)
        },
        relockIdle: () => {
          const now = Date.now()
          for (const t of get().tabs) {
            if (t.locked) continue
            const conn = get().connections.find((c) => c.id === t.connId)
            if (!conn?.lockByDefault || get().runs[t.id]?.pending || get().runs[t.id]?.running) continue
            const used = lastUse.get(t.id) ?? 0
            if (now - used < RELOCK_IDLE_MS) continue
            get().setLocked(t.id, true, 'cadeado fechado sozinho (10 min parada)')
            toast.info(`“${t.title}” voltou a ficar só leitura (10 min parada).`)
          }
        },
        cancel: async (tabId) => {
          const runId = get().runs[tabId]?.runId
          if (!runId) return
          setRun(tabId, { runId: null })
          await api.sql.cancel(runId).catch(() => undefined)
        },

        loadTables: async (connId, database, force) => {
          const key = schemaKey(connId, database)
          const current = get().tables[key]
          if (!force && current && current !== 'loading' && Array.isArray(current)) return
          if (current === 'loading') return
          set({ tables: { ...get().tables, [key]: 'loading' } })
          try {
            const list = await api.sql.tables(connId, database)
            set({ tables: { ...get().tables, [key]: list } })
          } catch (err) {
            set({ tables: { ...get().tables, [key]: { error: errorMessage(err) } } })
          }
        },
        loadColumns: async (connId, database, table) => {
          const key = schemaKey(connId, database, table)
          const cached = get().columns[key]
          if (Array.isArray(cached)) return cached
          set({ columns: { ...get().columns, [key]: 'loading' } })
          try {
            const cols = await api.sql.columns(connId, database, table)
            set({ columns: { ...get().columns, [key]: cols } })
            return cols
          } catch (err) {
            const rest = { ...get().columns }
            delete rest[key]
            set({ columns: rest })
            toast.error(errorMessage(err))
            return null
          }
        },
        loadDatabases: async (connId) => {
          try {
            const list = await api.sql.databases(connId)
            set({ databases: { ...get().databases, [connId]: list } })
          } catch (err) {
            toast.error(errorMessage(err))
          }
        },
      }
    },
    {
      name: 'sql-tabs',
      storage: persistStorage,
      partialize: (s) => ({ tabs: s.tabs, activeTab: s.activeTab }),
    },
  ),
)

// A prévia acabou sem decisão (tempo esgotado): o processo principal já desfez.
api.sql.onPendingEnded(({ pendingId }) => {
  const { runs } = useSql.getState()
  const entry = Object.entries(runs).find(([, r]) => r.pending?.pendingId === pendingId)
  if (!entry) return
  useSql.setState({
    runs: {
      ...runs,
      [entry[0]]: { ...entry[1], pending: null, notice: 'Desfeito sozinho: passou o tempo para confirmar.' },
    },
  })
})

export const runOf = (runs: Record<string, TabRun>, tabId: string | null): TabRun =>
  (tabId && runs[tabId]) || EMPTY_RUN
