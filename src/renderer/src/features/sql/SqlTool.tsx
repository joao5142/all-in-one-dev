import { useEffect, useMemo, useRef, useState } from 'react'
import { CircleCheck, GitCompareArrows, History, Network, Plus, Save, Sparkles } from 'lucide-react'
import { ENGINE_LABEL, USER_LIMITS, type SqlConnection } from '@shared/sql'
import { schemaToDbml } from '@shared/sql-schema'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import type { EditorApi } from '@/components/editor/editor-api'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { formatCode } from '@/lib/langkit/langkit'
import { toast } from '@/lib/toast'
import { useHotkey } from '@/lib/useHotkey'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { AgentPanel } from './components/AgentPanel'
import { ConnectionDialog } from './components/ConnectionDialog'
import { ResultPanel } from './components/ResultPanel'
import { useSqlAgent } from './sql-agent-store'
import { runOf, schemaKey, useSql } from './sql-store'
import { HistoryDialog } from './components/HistoryDialog'
import { quote } from './sql-ui'
import { openSaved, saveQuery } from './sql-saved'
import { TabBar, Toolbar } from './components/Toolbar'
import { ConnectionsTree } from './components/ConnectionsTree'
import { ConnectionPicker } from './components/ConnectionPicker'
import { SchemaCompareDialog } from './components/SchemaCompareDialog'

export function SqlTool() {
  const active = useNav((s) => s.tool) === 'sql'
  const connections = useSql((s) => s.connections)
  const loaded = useSql((s) => s.loaded)
  const tabs = useSql((s) => s.tabs)
  const activeTab = useSql((s) => s.activeTab)
  const runs = useSql((s) => s.runs)
  const tablesCache = useSql((s) => s.tables)
  const columnsCache = useSql((s) => s.columns)
  const [dialog, setDialog] = useState<SqlConnection | 'new' | null>(null)
  const [agentOpen, setAgentOpen] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [compareOpen, setCompareOpen] = useState(false)
  const [cursor, setCursor] = useState<[number, number]>([1, 1])

  // Abas destravadas de homologação/produção voltam a trancar depois de 10 min paradas.
  useEffect(() => {
    const timer = setInterval(() => useSql.getState().relockIdle(), 30_000)
    return () => clearInterval(timer)
  }, [])
  const editor = useRef<EditorApi | null>(null)

  useEffect(() => {
    if (active && !loaded) void useSql.getState().load()
    if (active) void useSqlAgent.getState().loadStatus()
  }, [active, loaded])

  const tab = tabs.find((t) => t.id === activeTab) ?? null
  const conn = connections.find((c) => c.id === tab?.connId) ?? null
  const run = runOf(runs, tab?.id ?? null)

  // Autocomplete: tabelas do banco da aba, com as colunas que já foram abertas.
  const schema = useMemo(() => {
    if (!tab) return undefined
    const list = tablesCache[schemaKey(tab.connId, tab.database)]
    if (!Array.isArray(list)) return undefined
    return Object.fromEntries(
      list.map((t) => {
        const cols = columnsCache[schemaKey(tab.connId, tab.database, t.name)]
        return [t.name, Array.isArray(cols) ? cols.map((c) => c.name) : []]
      }),
    )
  }, [tab, tablesCache, columnsCache])

  useEffect(() => {
    if (active && tab) void useSql.getState().loadTables(tab.connId, tab.database)
  }, [active, tab?.connId, tab?.database]) // eslint-disable-line react-hooks/exhaustive-deps

  const runNow = (): void => {
    if (!tab) return
    const selected = editor.current?.selection().trim()
    void useSql.getState().run(tab.id, selected || tab.sql)
  }
  const explain = (): void => {
    if (!tab || !conn) return
    setAgentOpen(true)
    const selected = editor.current?.selection().trim()
    void useSqlAgent
      .getState()
      .send(
        conn.id,
        tab.database,
        'Explique o que a consulta do editor faz, em poucas linhas, e diga se tem algum risco ou problema de desempenho.',
        selected || tab.sql,
      )
  }
  /**
   * Alteração proposta pelo agente: aba nova com o SQL, cadeado aberto (fica no
   * histórico) e roda. Com prévia ligada, nada grava até você confirmar; em
   * produção ainda é preciso digitar "produção". Sem prévia, só abre.
   */
  const runProposal = (sql: string): void => {
    if (!conn) return
    const s = useSql.getState()
    s.openTab(conn, sql, tab?.database, { locked: true })
    const id = useSql.getState().activeTab
    if (!id) return
    if (!conn.previewWrites) {
      toast.info('Esta conexão grava sem prévia: revise o SQL e rode você mesmo.')
      return
    }
    s.setLocked(id, false, 'cadeado aberto para alteração proposta pelo agente')
    void useSql.getState().run(id, sql)
  }
  const openSql = (sql: string): void => {
    if (!conn) return
    useSql.getState().openTab(conn, sql, tab?.database, { locked: true })
  }

  const format = (): void => {
    if (!tab || !conn) return
    try {
      const formatted = formatCode('sql', tab.sql)
      if (formatted && formatted !== tab.sql) useSql.getState().updateTab(tab.id, { sql: formatted })
    } catch {
      toast.error('Não consegui formatar: confira se o SQL está completo.')
    }
  }
  const save = (asNew = false): void => {
    if (tab && conn) void saveQuery(tab, conn, asNew)
  }
  const toDiagram = async (): Promise<void> => {
    if (!tab || !conn) return
    try {
      toast.info('Lendo tabelas e relações…')
      const snap = await api.sql.schema(conn.id, tab.database)
      if (!snap.tables.some((t) => t.kind === 'table')) {
        toast.error('Este banco não tem tabelas.')
        return
      }
      useNav.getState().send({ to: 'diagrams', format: 'dbml', content: schemaToDbml(snap) })
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  useHotkey('s', () => save(), active && Boolean(tab))
  useHotkey('s', () => save(true), active && Boolean(tab), true)
  useOpenRequest('sql', (p) => void openSaved(p))

  const header = (
    <PageHeader
      title="SQL"
      context={
        <ConnectionPicker
          conn={conn}
          database={tab?.database ?? ''}
          onEdit={setDialog}
          onNew={() => setDialog('new')}
        />
      }
      actions={
        <>
          <Button variant="outline" icon={<History size={13} />} onClick={() => setHistoryOpen(true)}>
            Histórico
          </Button>
          <Button
            variant="outline"
            icon={<Sparkles size={13} />}
            aria-pressed={agentOpen}
            onClick={() => setAgentOpen(!agentOpen)}
            className={
              agentOpen
                ? 'border-hue-assistant/40 bg-hue-assistant/10 text-hue-assistant hover:bg-hue-assistant/15'
                : undefined
            }
          >
            Agente
          </Button>
          <Button variant="hue" icon={<Plus size={14} />} onClick={() => setDialog('new')}>
            Nova conexão
          </Button>
        </>
      }
      menu={[
        {
          label: 'Diagrama do banco',
          icon: <Network size={14} />,
          disabled: !conn,
          onSelect: () => void toDiagram(),
        },
        {
          label: 'Comparar estruturas…',
          icon: <GitCompareArrows size={14} />,
          disabled: connections.length < 2,
          onSelect: () => setCompareOpen(true),
        },
        {
          label: 'Salvar consulta como…',
          icon: <Save size={14} />,
          disabled: !tab,
          onSelect: () => save(true),
        },
      ]}
    />
  )

  return (
    <div className="flex h-full min-h-0 flex-col">
      {header}
      <div className="flex min-h-0 flex-1">
        <ResizablePane
          as="aside"
          id="sql.connections"
          side="left"
          label="conexões"
          defaultSize={260}
          min={200}
          max={480}
          rest={agentOpen ? 700 : 400}
          className="flex flex-col border-r border-line"
        >
          <ConnectionsTree
            activeConn={conn?.id ?? null}
            activeDb={tab?.database ?? null}
            onEdit={setDialog}
            onTable={(c, db, table) => {
              const sql = `SELECT *\nFROM ${quote(c, table)}\nLIMIT 100;`
              const current = useSql.getState().tabs.find((t) => t.id === useSql.getState().activeTab)
              if (current && current.connId === c.id && current.database === db && !current.sql.trim())
                useSql.getState().updateTab(current.id, { sql })
              else useSql.getState().openTab(c, sql, db)
            }}
          />
        </ResizablePane>

        {!tab || !conn ? (
          <div className="flex min-w-0 flex-1 items-center justify-center">
            <EmptyState title={connections.length ? 'Escolha uma conexão' : 'Nenhuma conexão ainda'}>
              <p className="max-w-[440px] text-[13px] text-ink-muted">
                {connections.length
                  ? 'Clique numa conexão à esquerda para abrir uma aba de consulta.'
                  : 'Cadastre os bancos de cada projeto (MySQL e PostgreSQL). A senha fica no cofre do Windows, e produção abre só leitura.'}
              </p>
              {!connections.length && (
                <Button
                  variant="hue"
                  className="mt-3"
                  icon={<Plus size={14} />}
                  onClick={() => setDialog('new')}
                >
                  Cadastrar a primeira conexão
                </Button>
              )}
            </EmptyState>
          </div>
        ) : (
          <section className="flex min-w-0 flex-1 flex-col">
            <TabBar onNew={() => conn && useSql.getState().openTab(conn, '', tab.database)} />
            <Toolbar
              tab={tab}
              conn={conn}
              running={run.running}
              pending={Boolean(run.pending)}
              onRun={runNow}
              onExplain={explain}
              onFormat={format}
              onSave={() => save()}
              agentAllowed={conn.agent !== 'none'}
            />
            <div
              className="min-h-[120px] flex-1 overflow-hidden border-b border-line"
              onKeyDownCapture={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault()
                  e.stopPropagation()
                  runNow()
                }
              }}
            >
              <CodeEditor
                key={tab.id}
                label="Consulta SQL"
                value={tab.sql}
                onChange={(sql) => useSql.getState().updateTab(tab.id, { sql })}
                language="sql"
                sqlDialect={conn.engine}
                sqlSchema={schema}
                apiRef={editor}
                onCursorPos={(line, col) => setCursor([line, col])}
                placeholder={'SELECT * FROM tabela LIMIT 100;\n\nCtrl+Enter roda a seleção (ou tudo).'}
                className="h-full"
              />
            </div>
            <div className="flex flex-none items-center gap-3 overflow-hidden whitespace-nowrap border-b border-line bg-surface-1/60 px-3 py-1 font-mono text-[11px] text-ink-faint">
              <span>
                Ln {cursor[0]}, Col {cursor[1]}
              </span>
              <span>{ENGINE_LABEL[conn.engine]}</span>
              <span>
                limite de {USER_LIMITS.rows.toLocaleString('pt-BR')} linhas · {USER_LIMITS.timeoutMs / 60_000}{' '}
                min
              </span>
              <span className="flex-1" />
              {tab.locked ? (
                <span className="inline-flex items-center gap-1 text-ok">
                  <CircleCheck size={11} /> leitura conferida pelo banco
                </span>
              ) : (
                <span className="text-warn">
                  {conn.previewWrites ? 'alterações com prévia' : 'alterações gravam na hora'}
                </span>
              )}
            </div>
            <ResultPanel
              tabId={tab.id}
              run={run}
              conn={conn}
              title={tab.title}
              onPlan={() => {
                const selected = editor.current?.selection().trim()
                void useSql.getState().plan(tab.id, selected || tab.sql)
              }}
            />
          </section>
        )}

        {agentOpen && (
          <ResizablePane
            as="aside"
            id="sql.agent"
            side="right"
            label="agente SQL"
            defaultSize={360}
            min={300}
            max={640}
            rest={600}
            className="flex flex-col border-l border-line"
          >
            <AgentPanel
              conn={conn}
              database={tab?.database ?? ''}
              editorSql={() => editor.current?.selection().trim() || tab?.sql || ''}
              onOpenSql={openSql}
              onRunProposal={runProposal}
              onEditConnection={() => conn && setDialog(conn)}
            />
          </ResizablePane>
        )}
      </div>

      {historyOpen && (
        <HistoryDialog
          currentConn={conn?.id ?? null}
          onClose={() => setHistoryOpen(false)}
          onOpenSql={(connId, sql, database) => {
            const c = connections.find((x) => x.id === connId)
            if (!c) return
            useSql.getState().openTab(c, sql, database, { locked: true })
            setHistoryOpen(false)
          }}
        />
      )}
      {compareOpen && <SchemaCompareDialog current={conn} onClose={() => setCompareOpen(false)} />}
      {dialog && (
        <ConnectionDialog initial={dialog === 'new' ? null : dialog} onClose={() => setDialog(null)} />
      )}
    </div>
  )
}
