import { Lock, LockOpen, Play, Plus, Save, Sparkles, Square, WandSparkles, X } from 'lucide-react'
import { ENV_LABEL, type SqlConnection } from '@shared/sql'
import { Button, IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useSql, type SqlTab } from '../sql-store'
import { ENV_DOT } from '../sql-ui'

export function TabBar({ onNew }: { onNew?: () => void }) {
  const tabs = useSql((s) => s.tabs)
  const activeTab = useSql((s) => s.activeTab)
  const connections = useSql((s) => s.connections)
  return (
    <div
      role="tablist"
      aria-label="Abas de consulta"
      className="flex flex-none items-end gap-0.5 overflow-x-auto border-b border-line px-2 pt-1.5"
    >
      {tabs.map((t) => {
        const c = connections.find((x) => x.id === t.connId)
        const selected = t.id === activeTab
        return (
          <div
            key={t.id}
            role="tab"
            aria-selected={selected}
            tabIndex={0}
            onClick={() => useSql.getState().setActive(t.id)}
            onKeyDown={(e) => e.key === 'Enter' && useSql.getState().setActive(t.id)}
            onAuxClick={(e) => e.button === 1 && useSql.getState().closeTab(t.id)}
            className={cn(
              'group flex h-8 max-w-[220px] flex-none cursor-pointer items-center gap-1.5 rounded-t-lg border border-b-0 px-2.5 text-[13px]',
              selected
                ? 'border-line bg-bg text-ink'
                : 'border-transparent text-ink-muted hover:bg-surface-2',
            )}
          >
            {c && (
              <span
                className={cn('h-2 w-2 flex-none rounded-full', ENV_DOT[c.env])}
                title={ENV_LABEL[c.env]}
              />
            )}
            {t.locked ? <Lock size={11} className="flex-none text-ink-faint" /> : null}
            <span className="truncate">{t.title}</span>
            {t.savedPath && t.sql !== t.savedSql && (
              <span aria-label="não salva" className="h-1.5 w-1.5 flex-none rounded-full bg-warn" />
            )}
            <button
              type="button"
              aria-label={`Fechar ${t.title}`}
              onClick={(e) => {
                e.stopPropagation()
                useSql.getState().closeTab(t.id)
              }}
              className="rounded-sm p-0.5 text-ink-faint opacity-0 hover:bg-surface-3 hover:text-ink group-hover:opacity-100 aria-selected:opacity-100"
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
      {onNew && (
        <button
          type="button"
          aria-label="Nova aba"
          onClick={onNew}
          className="mb-1 flex h-7 w-7 flex-none items-center justify-center self-center rounded-md text-ink-faint hover:bg-surface-2 hover:text-ink"
        >
          <Plus size={14} />
        </button>
      )}
    </div>
  )
}

export function Toolbar({
  tab,
  conn,
  running,
  pending,
  onRun,
  onExplain,
  onFormat,
  onSave,
  agentAllowed,
}: {
  tab: SqlTab
  conn: SqlConnection
  running: boolean
  pending: boolean
  onRun: () => void
  onExplain: () => void
  onFormat: () => void
  onSave: () => void
  agentAllowed: boolean
}) {
  const databases = useSql((s) => s.databases[conn.id])
  const dbs = databases ?? (tab.database ? [tab.database] : [])
  const dirty = Boolean(tab.savedPath) && tab.sql !== tab.savedSql
  return (
    <div className="flex flex-none flex-wrap items-center gap-2 px-3 py-2">
      {running ? (
        <Button
          variant="danger"
          icon={<Square size={12} />}
          onClick={() => void useSql.getState().cancel(tab.id)}
        >
          Cancelar
        </Button>
      ) : (
        <Button
          variant="hue"
          icon={<Play size={13} />}
          disabled={pending}
          title={pending ? 'Confirme ou desfaça a alteração antes' : 'Roda a seleção, ou tudo (Ctrl+Enter)'}
          onClick={onRun}
        >
          Executar
          <span className="ml-1 rounded-sm border border-white/30 px-1 font-mono text-[10.5px] font-normal opacity-80">
            Ctrl ↵
          </span>
        </Button>
      )}
      <Button
        variant="outline"
        icon={<Sparkles size={13} />}
        disabled={!agentAllowed}
        title={agentAllowed ? 'O agente explica a consulta' : 'Agente desligado nesta conexão'}
        onClick={onExplain}
        className={cn(
          agentAllowed &&
            'border-hue-assistant/40 bg-hue-assistant/10 text-hue-assistant hover:bg-hue-assistant/15',
        )}
      >
        Explicar
      </Button>
      <IconButton label="Formatar SQL" className="h-8 w-8" onClick={onFormat}>
        <WandSparkles size={15} />
      </IconButton>
      <IconButton
        label={
          tab.savedPath
            ? `Salvar consulta em SQL/${tab.savedPath} (Ctrl+S)`
            : 'Salvar consulta na biblioteca (Ctrl+S)'
        }
        className="relative h-8 w-8"
        onClick={onSave}
      >
        <Save size={15} />
        {dirty && (
          <span aria-label="não salva" className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-warn" />
        )}
      </IconButton>
      <span className="flex-1" />
      {conn.engine !== 'sqlite' && (
        <select
          aria-label="Banco"
          value={tab.database}
          onFocus={() => !databases && void useSql.getState().loadDatabases(conn.id)}
          onChange={(e) => useSql.getState().updateTab(tab.id, { database: e.target.value })}
          className="h-8 max-w-[220px] rounded-lg border border-line bg-surface-1 px-2 font-mono text-xs outline-hidden"
        >
          {!dbs.includes(tab.database) && <option value={tab.database}>{tab.database || '(padrão)'}</option>}
          {dbs.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      )}
      <div
        role="group"
        aria-label="Cadeado da aba"
        className="flex h-8 items-center rounded-lg border border-line bg-surface-2 p-0.5 text-[12.5px]"
      >
        <button
          type="button"
          aria-pressed={tab.locked}
          onClick={() => !tab.locked && useSql.getState().setLocked(tab.id, true)}
          title="Só leitura: alterações são recusadas"
          className={cn(
            'inline-flex h-full items-center gap-1.5 rounded-md px-2.5',
            tab.locked ? 'bg-surface-1 font-semibold text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
          )}
        >
          <Lock size={12} /> Só leitura
        </button>
        <button
          type="button"
          aria-pressed={!tab.locked}
          onClick={() => tab.locked && useSql.getState().setLocked(tab.id, false)}
          title="Libera alterações nesta aba (com prévia, se ligada)"
          className={cn(
            'inline-flex h-full items-center gap-1.5 rounded-md px-2.5',
            !tab.locked ? 'bg-warn/15 font-semibold text-warn shadow-xs' : 'text-ink-muted hover:text-ink',
          )}
        >
          <LockOpen size={12} /> Pode alterar
        </button>
      </div>
    </div>
  )
}
