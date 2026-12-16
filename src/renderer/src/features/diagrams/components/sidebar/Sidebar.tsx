import React, { useMemo, useRef, useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { confirm } from '@/components/ui/dialogs'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { openDiagramFromLibrary } from '../../diagram-actions'
import { useDiagramDoc } from '../../diagram-doc-store'
import { isDiagramFile } from '../../lib/diagram-file'
import { useDiagramStore } from '../../store/diagramStore'
import type { Column, Table } from '../../types'

interface SidebarProps {
  onFocusNode?: (id: string) => void
  onCollapse?: (collapsed: boolean) => void
  onImportResult?: (message: string) => void
}

type Tab = 'files' | 'tables' | 'editor'

export const Sidebar: React.FC<SidebarProps> = ({ onFocusNode, onCollapse, onImportResult }) => {
  const [editorValue, setEditorValue] = useState('')
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [tab, setTab] = useState<Tab>('files')
  const [search, setSearch] = useState('')
  // Default behaviour is merge — user asked to never lose their current
  // diagram when importing more SQL/DBML. The checkbox lets them opt in to
  // the destructive "replace everything" import.
  const [replaceMode, setReplaceMode] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const docPath = useDiagramDoc((s) => s.path)
  const mode = useDiagramStore((s) => s.mode)
  const setMode = useDiagramStore((s) => s.setMode)
  const tables = useDiagramStore((s) => s.tables)
  const groups = useDiagramStore((s) => s.groups)
  const importFromSql = useDiagramStore((s) => s.importFromSql)
  const importFromDbml = useDiagramStore((s) => s.importFromDbml)

  const filteredTables = useMemo(() => {
    if (!search.trim()) return tables
    const q = search.toLowerCase()
    return tables.filter(
      (t) => t.name.toLowerCase().includes(q) || t.columns.some((c) => c.name.toLowerCase().includes(q)),
    )
  }, [tables, search])

  const handleParse = async () => {
    if (!editorValue.trim()) return
    if (replaceMode) {
      const ok = await confirm({
        title: 'Substituir tudo?',
        message:
          'Isso apaga as tabelas, colunas e relações atuais e usa só o conteúdo importado. Dá para voltar pelo histórico.',
        confirmLabel: 'Substituir',
        danger: true,
      })
      if (!ok) return
    }
    const opts = { replace: replaceMode }
    const summary = mode === 'sql' ? importFromSql(editorValue, opts) : importFromDbml(editorValue, opts)
    // Let Ctrl+Z hit the canvas undo instead of the textarea's native undo.
    textareaRef.current?.blur()
    const parts: string[] = []
    if (summary.mode === 'replace') {
      parts.push('Diagrama substituído')
      parts.push(summary.newTableCount + ' tabela(s)')
    } else {
      if (summary.newTableCount > 0) parts.push(summary.newTableCount + ' nova(s)')
      if (summary.mergedTableCount > 0) parts.push(summary.mergedTableCount + ' mesclada(s)')
      if (summary.newRelationshipCount > 0) parts.push(summary.newRelationshipCount + ' relacionamento(s)')
      if (parts.length === 0) parts.push('Nada novo para importar')
    }
    onImportResult?.(parts.join(' · '))
  }

  const toggleCollapse = () => {
    const next = !isCollapsed
    setIsCollapsed(next)
    onCollapse?.(next)
  }

  return (
    <ResizablePane
      as="aside"
      id={isCollapsed ? 'diagrams.sidebar.collapsed' : 'diagrams.sidebar'}
      side="left"
      label="painel lateral"
      defaultSize={isCollapsed ? 48 : 300}
      min={isCollapsed ? 48 : 220}
      max={isCollapsed ? 48 : 560}
      className="bg-surface-1 border-r border-line flex flex-col h-full"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-line h-[45px]">
        {!isCollapsed && (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-ink font-semibold text-sm">
              {tab === 'files' ? 'Diagramas salvos' : tab === 'tables' ? 'Tabelas' : 'Importar SQL/DBML'}
            </span>
            {tab === 'tables' && (
              <span className="text-[11px] text-ink-faint font-medium">({tables.length})</span>
            )}
          </div>
        )}
        <div className="flex items-center gap-0.5">
          {!isCollapsed && (
            <>
              <IconBtn
                active={tab === 'files'}
                title="Diagramas salvos (pastas)"
                onClick={() => setTab('files')}
              >
                <FolderIcon />
              </IconBtn>
              <IconBtn active={tab === 'tables'} title="Lista de tabelas" onClick={() => setTab('tables')}>
                <ListIcon />
              </IconBtn>
              <IconBtn active={tab === 'editor'} title="Editor de codigo" onClick={() => setTab('editor')}>
                <CodeIcon />
              </IconBtn>
            </>
          )}
          <IconBtn title={isCollapsed ? 'Expandir' : 'Recolher'} onClick={toggleCollapse}>
            {isCollapsed ? <ChevronRight /> : <ChevronLeft />}
          </IconBtn>
        </div>
      </div>

      {isCollapsed ? null : tab === 'files' ? (
        <LibraryTree
          area="diagramas"
          title="Pastas e diagramas"
          rootLabel="Diagramas"
          fileFilter={isDiagramFile}
          activeFile={docPath}
          onOpenFile={(p) => void openDiagramFromLibrary(p)}
          fileIcon={() => <DiagramFileIcon />}
          importFilters={[{ name: 'Diagramas (JSON)', extensions: ['json'] }]}
          className="min-h-0 flex-1"
        />
      ) : tab === 'tables' ? (
        <>
          {tables.length > 0 && (
            <div className="px-3 py-2 border-b border-line">
              <div className="relative">
                <span className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-faint">
                  <SearchIcon />
                </span>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar tabela ou coluna"
                  className="w-full pl-7 pr-2 py-1.5 text-[12px] bg-surface-2 border border-line rounded-md text-ink placeholder-gray-400 focus:outline-hidden focus:ring-1 focus:ring-indigo-400 focus:border-indigo-400"
                />
              </div>
            </div>
          )}

          <div className="flex-1 overflow-y-auto">
            {filteredTables.length === 0 ? (
              <EmptyState hasTables={tables.length > 0} />
            ) : (
              <div className="p-2 space-y-2">
                {filteredTables.map((t) => (
                  <TableCard
                    key={t.id}
                    table={t}
                    groupName={groups.find((g) => g.id === t.groupId)?.name}
                    onFocus={() => onFocusNode?.(t.id)}
                  />
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-2 border-b border-line">
            <div className="inline-flex rounded-md bg-surface-2 p-0.5 text-xs">
              <button
                onClick={() => setMode('sql')}
                className={
                  'px-3 py-1 rounded-sm transition ' +
                  (mode === 'sql' ? 'bg-surface-1 shadow-sm text-ink' : 'text-ink-muted hover:text-ink')
                }
              >
                SQL
              </button>
              <button
                onClick={() => setMode('dbml')}
                className={
                  'px-3 py-1 rounded-sm transition ' +
                  (mode === 'dbml' ? 'bg-surface-1 shadow-sm text-ink' : 'text-ink-muted hover:text-ink')
                }
              >
                DBML
              </button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            value={editorValue}
            onChange={(e) => setEditorValue(e.target.value)}
            placeholder={
              mode === 'sql'
                ? 'CREATE TABLE users (\n  id INT PRIMARY KEY,\n  name VARCHAR(100)\n);'
                : 'Table users {\n  id int [pk]\n  name varchar\n}'
            }
            className="flex-1 w-full p-3 text-[12px] font-mono text-ink bg-surface-1 resize-none focus:outline-hidden"
            spellCheck={false}
          />
          <div className="p-3 border-t border-line space-y-2">
            <label
              className="flex items-start gap-2 text-[11px] leading-tight text-ink-muted cursor-pointer select-none"
              title="Se desmarcado, as tabelas existentes são mantidas e só o que é novo é adicionado."
            >
              <input
                type="checkbox"
                checked={replaceMode}
                onChange={(e) => setReplaceMode(e.target.checked)}
                className="mt-0.5 accent-indigo-600"
              />
              <span>
                <span className="font-medium text-ink">Substituir tudo</span>
                <span className="block text-ink-faint">
                  {replaceMode
                    ? 'Apaga o diagrama atual e usa apenas o importado.'
                    : 'Mescla: mantém o que existe e adiciona o que é novo.'}
                </span>
              </span>
            </label>
            <button
              onClick={handleParse}
              className={
                'w-full px-3 py-2 text-white rounded-md text-sm font-medium transition ' +
                (replaceMode ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:brightness-110')
              }
            >
              {replaceMode ? 'Substituir com' : 'Importar'} {mode.toUpperCase()}
            </button>
          </div>
        </div>
      )}
    </ResizablePane>
  )
}

/* ------------------- Table card ------------------- */

interface TableCardProps {
  table: Table
  groupName?: string
  onFocus: () => void
}

const TableCard: React.FC<TableCardProps> = ({ table, groupName, onFocus }) => {
  const [open, setOpen] = useState(false)
  const color = table.color || '#6366f1'

  return (
    <div className="rounded-md border border-line bg-surface-1 overflow-hidden hover:border-ink-faint transition">
      <div
        className="flex items-center gap-2 px-2 py-1.5 cursor-pointer select-none"
        style={{
          background: 'linear-gradient(to right, ' + hexToRgba(color, 0.12) + ', transparent)',
        }}
        onClick={onFocus}
        onDoubleClick={() => setOpen((v) => !v)}
        title="Clique para focar. Duplo-clique para expandir/recolher."
      >
        <span className="w-1.5 h-5 rounded-xs shrink-0" style={{ backgroundColor: color }} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink truncate">{table.name || 'untitled'}</span>
            {table.isView && (
              <span className="text-[9px] px-1 py-px rounded-sm bg-violet-500/15 text-violet-300 font-semibold tracking-wide">
                VIEW
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-ink-faint">
            <span>{table.columns.length} col</span>
            {groupName && (
              <>
                <span>&middot;</span>
                <span className="truncate">{groupName}</span>
              </>
            )}
          </div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation()
            setOpen((v) => !v)
          }}
          className="p-1 rounded-sm hover:bg-surface-2 text-ink-faint shrink-0"
          title={open ? 'Recolher' : 'Expandir'}
        >
          <Chevron direction={open ? 'down' : 'right'} />
        </button>
      </div>

      {open && (
        <div className="border-t border-line">
          {table.columns.length === 0 ? (
            <div className="px-3 py-2 text-[11px] italic text-ink-faint">Nenhuma coluna</div>
          ) : (
            <ul>
              {table.columns.map((col) => (
                <ColumnRow key={col.id} column={col} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

const ColumnRow: React.FC<{ column: Column }> = ({ column }) => {
  const isPK = column.constraints.includes('PK')
  const isFK = column.constraints.includes('FK')
  const notNull = column.constraints.includes('NOT NULL')
  const isUnique = column.constraints.includes('UNIQUE')

  return (
    <li className="flex items-center gap-2 px-2 py-1 text-[12px] hover:bg-surface-2 border-b border-line last:border-b-0">
      <span className="w-4 shrink-0 flex items-center justify-center">
        {isPK ? (
          <KeyIcon className="text-amber-500" title="Primary Key" />
        ) : isFK ? (
          <LinkIcon className="text-sky-500" title="Foreign Key" />
        ) : (
          <span className="w-2 h-2 rounded-full bg-surface-3" />
        )}
      </span>
      <span className={'flex-1 truncate font-mono ' + (isPK ? 'text-ink font-semibold' : 'text-ink')}>
        {column.name}
      </span>
      <span className="text-[10px] text-ink-faint font-mono uppercase truncate max-w-[90px]">
        {column.type}
      </span>
      <span className="flex items-center gap-0.5 shrink-0">
        {isUnique && <Badge color="violet" label="U" title="Unique" />}
        {notNull ? (
          <Badge color="slate" label="NN" title="Not Null" />
        ) : (
          <Badge color="gray" label="N" title="Nullable" muted />
        )}
      </span>
    </li>
  )
}

/* ------------------- Helpers ------------------- */

function hexToRgba(hex: string, a = 1): string {
  const h = hex.replace('#', '')
  const bigint = parseInt(
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h,
    16,
  )
  const r = (bigint >> 16) & 255
  const g = (bigint >> 8) & 255
  const b = bigint & 255
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')'
}

const EmptyState: React.FC<{ hasTables: boolean }> = ({ hasTables }) => (
  <div className="p-6 text-center">
    <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-2 text-ink-faint mb-2">
      <TableIcon />
    </div>
    <p className="text-[12px] text-ink-muted">
      {hasTables ? 'Nenhuma tabela corresponde a busca.' : 'Nenhuma tabela ainda.'}
    </p>
    {!hasTables && (
      <p className="text-[11px] text-ink-faint mt-1">Use o editor de codigo para importar SQL ou DBML.</p>
    )}
  </div>
)

/* ------------------- Icons & UI ------------------- */

const IconBtn: React.FC<
  React.PropsWithChildren<{ onClick?: () => void; title?: string; active?: boolean }>
> = ({ children, onClick, title, active }) => (
  <button
    onClick={onClick}
    title={title}
    className={
      'p-1.5 rounded-sm hover:bg-surface-2 transition ' +
      (active ? 'text-indigo-300 bg-accent/10' : 'text-ink-muted')
    }
  >
    {children}
  </button>
)

const Badge: React.FC<{
  color: 'slate' | 'violet' | 'gray'
  label: string
  title?: string
  muted?: boolean
}> = ({ color, label, title, muted }) => {
  const cls =
    color === 'violet'
      ? 'bg-violet-500/15 text-violet-300'
      : color === 'slate'
        ? 'bg-surface-2 text-ink-muted'
        : muted
          ? 'bg-transparent text-ink-faint'
          : 'bg-surface-2 text-ink-muted'
  return (
    <span title={title} className={'text-[9px] px-1 py-px rounded-sm font-bold tracking-wide ' + cls}>
      {label}
    </span>
  )
}

const ListIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="8" y1="6" x2="21" y2="6" />
    <line x1="8" y1="12" x2="21" y2="12" />
    <line x1="8" y1="18" x2="21" y2="18" />
    <line x1="3" y1="6" x2="3.01" y2="6" />
    <line x1="3" y1="12" x2="3.01" y2="12" />
    <line x1="3" y1="18" x2="3.01" y2="18" />
  </svg>
)

const CodeIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </svg>
)

const ChevronLeft = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="15 18 9 12 15 6" />
  </svg>
)

const ChevronRight = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="9 18 15 12 9 6" />
  </svg>
)

const Chevron: React.FC<{ direction: 'down' | 'right' }> = ({ direction }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{
      transform: direction === 'down' ? 'rotate(0deg)' : 'rotate(-90deg)',
      transition: 'transform 150ms ease',
    }}
  >
    <polyline points="6 9 12 15 18 9" />
  </svg>
)

const SearchIcon = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="11" cy="11" r="7" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
)

const KeyIcon: React.FC<{ className?: string; title?: string }> = ({ className, title }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-label={title}
  >
    <path
      d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

const LinkIcon: React.FC<{ className?: string; title?: string }> = ({ className, title }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-label={title}
  >
    <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
    <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
  </svg>
)

const TableIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <line x1="15" y1="3" x2="15" y2="21" />
  </svg>
)

const FolderIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
  </svg>
)

const DiagramFileIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="3" y="4" width="7" height="6" rx="1" />
    <rect x="14" y="14" width="7" height="6" rx="1" />
    <path d="M10 7h4a3 3 0 0 1 3 3v4" />
  </svg>
)
