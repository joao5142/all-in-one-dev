import { useEffect, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Eye,
  FileCode2,
  KeyRound,
  Link2,
  Loader2,
  Lock,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Table2,
} from 'lucide-react'
import {
  databaseLabel,
  ENV_LABEL,
  type SchemaColumn,
  type SchemaTable,
  type SqlConnection,
} from '@shared/sql'
import { IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useLibrary } from '@/platform/library/library-store'
import { openSaved, projectFolder, queryTitle, savedByProject } from '../sql-saved'
import { schemaKey, useSql } from '../sql-store'
import { ENV_DOT, isInsecure } from '../sql-ui'
import { focusConnection, useConnectionGroups } from '../sql-connections'

/** Colunas mostradas antes do "mais N colunas". */
const COLUMNS_SHOWN = 6

const fmt = (n: number): string => n.toLocaleString('pt-BR')

/** "C:\Users\voce\Downloads\loja.sqlite" -> "Downloads/loja.sqlite" */
function shortPath(p: string): string {
  const parts = p.split(/[\\/]/).filter(Boolean)
  return parts.slice(-2).join('/')
}

function SectionTitle({ children, count }: { children: string; count?: number }) {
  return (
    <div className="flex items-center px-2 pb-1 pt-3 text-xs font-semibold text-ink-muted">
      <span className="flex-1">{children}</span>
      {count !== undefined && <span className="font-normal tabular-nums text-ink-faint">{count}</span>}
    </div>
  )
}

/**
 * Lateral do SQL: a conexão aberta (cartão + tabelas e visões), as consultas
 * salvas do projeto e as outras conexões.
 */
export function ConnectionsTree({
  activeConn,
  activeDb,
  onEdit,
  onTable,
}: {
  activeConn: string | null
  activeDb: string | null
  onEdit: (c: SqlConnection) => void
  onTable: (c: SqlConnection, database: string, table: string) => void
}) {
  const connections = useSql((s) => s.connections)
  const secure = useSql((s) => s.secure)
  const groups = useConnectionGroups()
  const savedTree = useLibrary((s) => s.trees.sql)
  const [filter, setFilter] = useState('')
  const conn = connections.find((c) => c.id === activeConn) ?? null
  const db = conn ? (activeDb ?? conn.database) : ''

  useEffect(() => {
    void useLibrary.getState().refresh('sql')
  }, [])

  const saved = savedByProject(savedTree)
  const savedHere = conn ? saved.filter((g) => g.project === projectFolder(conn.project)) : saved
  const others = groups
    .map(([project, list]) => [project, list.filter((c) => c.id !== activeConn)] as const)
    .filter(([, list]) => list.length > 0)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-none px-3 pb-2 pt-3">
        <div className="mb-2 text-xs font-semibold text-ink-muted">Conexões</div>
        {conn && (
          <label className="flex h-8 items-center gap-2 rounded-lg border border-line bg-surface-1 px-2.5 focus-within:border-hue">
            <Search size={13} className="flex-none text-ink-faint" />
            <input
              aria-label="Filtrar tabelas"
              placeholder="Filtrar tabelas e colunas"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-hidden placeholder:text-ink-faint"
            />
          </label>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {conn && (
          <>
            <div className="group flex items-center gap-2 rounded-[10px] border border-line bg-surface-1 px-3 py-2">
              <span className={cn('h-2 w-2 flex-none rounded-full', ENV_DOT[conn.env])} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-semibold">
                  {databaseLabel(conn, db) || conn.host}
                </div>
                <div
                  className="truncate font-mono text-[11px] text-ink-muted"
                  title={conn.engine === 'sqlite' ? conn.database : undefined}
                >
                  {conn.engine === 'sqlite'
                    ? shortPath(conn.database)
                    : `${conn.user}@${conn.host}:${conn.port}`}
                </div>
              </div>
              {conn.lockByDefault && (
                <Lock size={12} className="flex-none text-ink-faint" aria-label="abre só leitura" />
              )}
              <IconButton
                label="Editar conexão"
                className="h-6 w-6 opacity-0 group-hover:opacity-100 focus:opacity-100"
                onClick={() => onEdit(conn)}
              >
                <Pencil size={12} />
              </IconButton>
            </div>
            <SchemaTree conn={conn} database={db} filter={filter} onTable={(t) => onTable(conn, db, t)} />
          </>
        )}

        {savedHere.length > 0 && (
          <>
            <SectionTitle count={savedHere.reduce((n, g) => n + g.files.length, 0)}>
              Consultas salvas
            </SectionTitle>
            <ul aria-label="Consultas salvas">
              {savedHere.map((g) =>
                g.files.map((f) => (
                  <li key={f}>
                    <button
                      type="button"
                      onClick={() => void openSaved(f)}
                      title={`SQL/${f}`}
                      className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[13px] hover:bg-surface-2"
                    >
                      <FileCode2 size={13} className="flex-none text-hue" />
                      <span className="min-w-0 flex-1 truncate">{queryTitle(f)}</span>
                      {!conn && (
                        <span className="flex-none truncate text-[11px] text-ink-faint">{g.project}</span>
                      )}
                    </button>
                  </li>
                )),
              )}
            </ul>
          </>
        )}

        {others.length > 0 && (
          <>
            <SectionTitle>{conn ? 'Outras conexões' : 'Projetos'}</SectionTitle>
            <ul aria-label="Conexões">
              {others.map(([project, list]) => (
                <li key={project} className="mb-1">
                  <div className="truncate px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                    {project}
                  </div>
                  <ul>
                    {list.map((c) => (
                      <li key={c.id}>
                        <div className="group flex items-center gap-1 rounded-md pr-1 hover:bg-surface-2">
                          <button
                            type="button"
                            onClick={() => focusConnection(c)}
                            className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1 text-left text-[13px]"
                          >
                            <span className={cn('h-2 w-2 flex-none rounded-full', ENV_DOT[c.env])} />
                            <span className="min-w-0 flex-1 truncate">
                              {ENV_LABEL[c.env]}{' '}
                              <span className="font-mono text-xs text-ink-muted">
                                · {databaseLabel(c) || c.host}
                              </span>
                            </span>
                            {c.lockByDefault && <Lock size={11} className="flex-none text-ink-faint" />}
                            {!c.hasPassword && c.engine !== 'sqlite' && (
                              <KeyRound
                                size={11}
                                className="flex-none text-ink-faint"
                                aria-label="sem senha guardada"
                              />
                            )}
                          </button>
                          <IconButton
                            label="Editar conexão"
                            className="h-6 w-6 opacity-0 group-hover:opacity-100 focus:opacity-100"
                            onClick={() => onEdit(c)}
                          >
                            <Pencil size={12} />
                          </IconButton>
                        </div>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {conn && <StatusFooter conn={conn} />}
      {!secure && (
        <p className="border-t border-line px-3 py-2 text-[11px] text-warn">
          Sem cofre do sistema: as senhas valem só até fechar o app.
        </p>
      )}
    </div>
  )
}

function StatusFooter({ conn }: { conn: SqlConnection }) {
  const insecure = isInsecure(conn)
  return (
    <div
      className={cn(
        'flex flex-none items-center gap-1.5 border-t border-line px-3 py-2 text-xs',
        insecure ? 'text-warn' : 'text-ink-muted',
      )}
    >
      {insecure ? (
        <ShieldAlert size={13} className="flex-none" />
      ) : (
        <ShieldCheck size={13} className="flex-none text-ok" />
      )}
      <span className="truncate">
        {conn.engine === 'sqlite'
          ? 'Arquivo local · sem rede'
          : insecure
            ? 'Sem SSL: dados passam abertos'
            : conn.ssl
              ? `SSL${conn.sslVerify ? ' conferido' : ''} · ${conn.host}`
              : `Este computador · ${conn.host}`}
      </span>
    </div>
  )
}

function SchemaTree({
  conn,
  database,
  filter,
  onTable,
}: {
  conn: SqlConnection
  database: string
  filter: string
  onTable: (table: string) => void
}) {
  const entry = useSql((s) => s.tables[schemaKey(conn.id, database)])
  const columns = useSql((s) => s.columns)

  useEffect(() => {
    if (entry === undefined) void useSql.getState().loadTables(conn.id, database)
  }, [entry, conn.id, database])

  if (entry === undefined || entry === 'loading')
    return (
      <div className="flex items-center gap-2 px-2 py-3 text-xs text-ink-faint">
        <Loader2 size={12} className="animate-spin" /> Lendo tabelas…
      </div>
    )
  if (!Array.isArray(entry))
    return (
      <div className="flex items-start gap-2 px-2 py-3 text-xs text-danger">
        <span className="min-w-0 flex-1">{entry.error}</span>
        <IconButton
          label="Tentar de novo"
          className="h-5 w-5"
          onClick={() => void useSql.getState().loadTables(conn.id, database, true)}
        >
          <RefreshCw size={11} />
        </IconButton>
      </div>
    )

  const q = filter.trim().toLowerCase()
  const colsOf = (t: SchemaTable): SchemaColumn[] | null => {
    const c = columns[schemaKey(conn.id, database, t.name)]
    return Array.isArray(c) ? c : null
  }
  const matches = (t: SchemaTable): boolean =>
    !q ||
    t.name.toLowerCase().includes(q) ||
    Boolean(colsOf(t)?.some((c) => c.name.toLowerCase().includes(q)))
  const tables = entry.filter((t) => t.kind === 'table' && matches(t))
  const views = entry.filter((t) => t.kind === 'view' && matches(t))

  const list = (items: SchemaTable[], label: string) => (
    <ul aria-label={`${label} de ${database || databaseLabel(conn)}`}>
      {items.map((t) => (
        <TableRow
          key={t.name}
          conn={conn}
          database={database}
          table={t}
          cols={colsOf(t)}
          filter={q}
          onTable={onTable}
        />
      ))}
    </ul>
  )

  return (
    <div>
      <SectionTitle count={tables.length}>Tabelas</SectionTitle>
      {list(tables, 'Tabelas')}
      {tables.length === 0 && <p className="px-2 py-1 text-xs text-ink-faint">Nenhuma tabela.</p>}
      {views.length > 0 && (
        <>
          <SectionTitle count={views.length}>Visões</SectionTitle>
          {list(views, 'Visões')}
        </>
      )}
    </div>
  )
}

function TableRow({
  conn,
  database,
  table: t,
  cols,
  filter,
  onTable,
}: {
  conn: SqlConnection
  database: string
  table: SchemaTable
  cols: SchemaColumn[] | null
  filter: string
  onTable: (table: string) => void
}) {
  const [open, setOpen] = useState(false)
  // Filtro que casa com uma coluna abre a tabela para mostrar onde está.
  const colHit = Boolean(filter && cols?.some((c) => c.name.toLowerCase().includes(filter)))
  const expanded = open || colHit
  const toggle = (): void => {
    setOpen(!expanded)
    if (!expanded) void useSql.getState().loadColumns(conn.id, database, t.name)
  }
  return (
    <li>
      <div
        className={cn(
          'flex items-center gap-1.5 rounded-md px-1.5 py-[3px] text-[13px]',
          expanded ? 'bg-surface-2' : 'hover:bg-surface-2',
        )}
      >
        <button
          type="button"
          aria-label={expanded ? `Fechar ${t.name}` : `Colunas de ${t.name}`}
          onClick={toggle}
          className="text-ink-faint hover:text-ink"
        >
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        {t.kind === 'view' ? (
          <Eye size={13} className="flex-none text-ink-faint" />
        ) : (
          <Table2 size={13} className="flex-none text-hue" />
        )}
        <button
          type="button"
          aria-expanded={expanded}
          onClick={(e) => {
            // o segundo clique de um duplo clique não fecha de novo: o duplo clique é só o SELECT
            if (e.detail <= 1) toggle()
          }}
          onDoubleClick={() => onTable(t.name)}
          title="Clique: mostra as colunas · Duplo clique: SELECT nesta tabela"
          className={cn('min-w-0 flex-1 truncate text-left font-mono', expanded && 'font-semibold')}
        >
          {t.name}
        </button>
        {t.rows !== null && t.rows >= 0 && (
          <span className="flex-none font-mono text-[11px] tabular-nums text-ink-faint">{fmt(t.rows)}</span>
        )}
      </div>
      {expanded && <ColumnList cols={cols} filter={filter} />}
    </li>
  )
}

function ColumnList({ cols, filter }: { cols: SchemaColumn[] | null; filter: string }) {
  const [all, setAll] = useState(false)
  if (!cols)
    return (
      <div className="py-0.5 pl-9 text-[11px] text-ink-faint">
        <Loader2 size={10} className="inline animate-spin" /> colunas…
      </div>
    )
  const list = filter ? cols.filter((c) => c.name.toLowerCase().includes(filter)) : cols
  const shown = all || filter ? list : list.slice(0, COLUMNS_SHOWN)
  const hidden = list.length - shown.length
  return (
    <ul className="pb-1 pl-9 pr-1.5">
      {shown.map((c) => (
        <li
          key={c.name}
          className="flex items-center gap-1.5 py-[3px] font-mono text-xs"
          title={c.ref ? `→ ${c.ref}` : c.default ? `padrão: ${c.default}` : undefined}
        >
          <span className="min-w-0 truncate">{c.name}</span>
          {c.ref && <Link2 size={10} className="flex-none text-ink-faint" aria-label={`liga em ${c.ref}`} />}
          <span className="flex-1" />
          {c.key && (
            <span
              className={cn(
                'flex-none rounded-sm px-1 text-[10px] font-semibold',
                c.key === 'PK'
                  ? 'bg-warn/15 text-warn'
                  : c.key === 'FK'
                    ? 'bg-hue/15 text-hue'
                    : 'bg-surface-2 text-ink-muted',
              )}
            >
              {c.key}
            </span>
          )}
          <span className="max-w-[45%] flex-none truncate text-ink-faint">{c.type}</span>
        </li>
      ))}
      {hidden > 0 && (
        <li>
          <button
            type="button"
            onClick={() => setAll(true)}
            className="py-0.5 text-xs text-hue hover:underline"
          >
            mais {hidden} {hidden === 1 ? 'coluna' : 'colunas'}
          </button>
        </li>
      )}
    </ul>
  )
}
