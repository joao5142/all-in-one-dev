import React, { useEffect, useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { useDiagramStore } from '../../store/diagramStore'
import type { Column, ColumnConstraint } from '../../types'

interface PropertiesPanelProps {
  selectedId: string | null
  onClose: () => void
}

const COMMON_TYPES = [
  'uuid',
  'int',
  'bigint',
  'serial',
  'varchar(20)',
  'varchar(50)',
  'varchar(100)',
  'varchar(255)',
  'text',
  'boolean',
  'timestamp',
  'timestamptz',
  'date',
  'json',
  'jsonb',
  'decimal(10,2)',
  'enum',
]

const GROUP_COLORS = [
  '#f59e6b',
  '#ec4899',
  '#8b5cf6',
  '#6366f1',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#3b82f6',
  '#64748b',
]

export const PropertiesPanel: React.FC<PropertiesPanelProps> = ({ selectedId, onClose }) => {
  const {
    tables,
    groups,
    updateTable,
    renameTable,
    deleteTable,
    duplicateTable,
    toggleTableView,
    addColumn,
    updateColumn,
    deleteColumn,
    updateGroup,
    deleteGroup,
    addTableToGroup,
    removeTableFromGroup,
  } = useDiagramStore()

  const table = tables.find((t) => t.id === selectedId) || null
  const group = groups.find((g) => g.id === selectedId) || null

  if (!selectedId || (!table && !group)) return null

  return (
    <ResizablePane
      as="aside"
      id="diagrams.properties"
      side="right"
      label="propriedades"
      defaultSize={320}
      min={260}
      max={600}
      rest={640}
      className="bg-surface-1 border-l border-line flex flex-col h-full"
    >
      <div className="flex items-center justify-between px-3 py-2 border-b border-line">
        <div className="flex items-center gap-2">
          <span className="text-ink font-semibold text-sm">{table ? 'Tabela' : 'Grupo'}</span>
          <span className="text-[11px] text-ink-faint">{table ? table.name : group?.name}</span>
        </div>
        <button onClick={onClose} className="text-ink-faint hover:text-ink text-sm px-2" title="Fechar">
          x
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {table && (
          <TableEditor
            key={table.id}
            tableId={table.id}
            tableName={table.name}
            tableColor={table.color}
            isView={!!table.isView}
            groupId={table.groupId}
            columns={table.columns}
            groups={groups}
            onRename={(n) => renameTable(table.id, n)}
            onDelete={() => {
              deleteTable(table.id)
              onClose()
            }}
            onDuplicate={() => duplicateTable(table.id)}
            onToggleView={() => toggleTableView(table.id)}
            onUpdateTable={(u) => updateTable(table.id, u)}
            onAddColumn={(col) => addColumn(table.id, col)}
            onUpdateColumn={(cid, updates) => updateColumn(table.id, cid, updates)}
            onDeleteColumn={(cid) => deleteColumn(table.id, cid)}
            onAssignGroup={(gid) => {
              if (gid === '') removeTableFromGroup(table.id)
              else addTableToGroup(table.id, gid)
            }}
          />
        )}

        {group && (
          <GroupEditor
            key={group.id}
            groupId={group.id}
            name={group.name}
            color={group.color}
            width={group.width ?? 600}
            height={group.height ?? 400}
            tableCount={group.tableIds.length}
            onUpdate={(u) => updateGroup(group.id, u)}
            onDelete={() => {
              deleteGroup(group.id)
              onClose()
            }}
          />
        )}
      </div>
    </ResizablePane>
  )
}

// =========================================================
// Table editor
// =========================================================
interface TableEditorProps {
  tableId: string
  tableName: string
  tableColor?: string
  isView: boolean
  groupId?: string
  columns: Column[]
  groups: { id: string; name: string }[]
  onRename: (name: string) => void
  onDelete: () => void
  onDuplicate: () => void
  onToggleView: () => void
  onUpdateTable: (u: { color?: string }) => void
  onAddColumn: (col: Column) => void
  onUpdateColumn: (columnId: string, updates: Partial<Column>) => void
  onDeleteColumn: (columnId: string) => void
  onAssignGroup: (groupId: string) => void
}

const TableEditor: React.FC<TableEditorProps> = ({
  tableId,
  tableName,
  tableColor,
  isView,
  groupId,
  columns,
  groups,
  onRename,
  onDelete,
  onDuplicate,
  onToggleView,
  onUpdateTable,
  onAddColumn,
  onUpdateColumn,
  onDeleteColumn,
  onAssignGroup,
}) => {
  const [nameDraft, setNameDraft] = useState(tableName)

  useEffect(() => {
    setNameDraft(tableName)
  }, [tableName])

  const commitName = () => {
    const trimmed = nameDraft.trim()
    if (trimmed && trimmed !== tableName) onRename(trimmed)
    else setNameDraft(tableName)
  }

  const handleAddColumn = () => {
    const newCol: Column = {
      id: 'col-' + tableId + '-' + Date.now(),
      name: 'nova_coluna',
      type: 'varchar(255)',
      constraints: [],
    }
    onAddColumn(newCol)
  }

  return (
    <div className="p-3 flex flex-col gap-3">
      <Field label="Nome da tabela">
        <input
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
        />
      </Field>

      <Field label="Cor do cabecalho">
        <div className="flex items-center gap-2 flex-wrap">
          {GROUP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdateTable({ color: c })}
              title={c}
              className={
                'w-5 h-5 rounded-sm border transition ' +
                (tableColor === c ? 'ring-2 ring-indigo-400 border-surface-1' : 'border-line')
              }
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            value={tableColor || '#6366f1'}
            onChange={(e) => onUpdateTable({ color: e.target.value })}
            className="w-6 h-6 p-0 border border-line rounded-sm cursor-pointer"
            title="Cor customizada"
          />
        </div>
      </Field>

      <Field label="Grupo">
        <select
          value={groupId || ''}
          onChange={(e) => onAssignGroup(e.target.value)}
          className="w-full px-2 py-1.5 text-sm border border-line rounded-sm bg-surface-1 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
        >
          <option value="">- Sem grupo -</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </Field>

      <div className="flex items-center gap-2">
        <label className="flex items-center gap-1.5 text-xs text-ink">
          <input type="checkbox" checked={isView} onChange={onToggleView} />
          View
        </label>
        <button
          onClick={onDuplicate}
          className="ml-auto px-2 py-1 text-xs rounded-sm border border-line text-ink hover:bg-surface-2"
        >
          Duplicar
        </button>
        <button
          onClick={onDelete}
          className="px-2 py-1 text-xs rounded-sm border border-danger/40 text-danger hover:bg-danger/10"
        >
          Excluir
        </button>
      </div>

      <div className="pt-2 border-t border-line">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-ink uppercase tracking-wide">
            Colunas ({columns.length})
          </span>
          <button
            onClick={handleAddColumn}
            className="text-xs px-2 py-0.5 rounded-sm bg-indigo-600 text-on-accent hover:brightness-110"
          >
            + coluna
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {columns.map((col) => (
            <ColumnRow
              key={col.id}
              column={col}
              onUpdate={(u) => onUpdateColumn(col.id, u)}
              onDelete={() => onDeleteColumn(col.id)}
            />
          ))}
          {columns.length === 0 && (
            <div className="text-[11px] text-ink-faint italic">
              Nenhuma coluna. Clique em "+ coluna" para adicionar.
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// =========================================================
// Column row
// =========================================================
interface ColumnRowProps {
  column: Column
  onUpdate: (u: Partial<Column>) => void
  onDelete: () => void
}

const CONSTRAINT_LIST: { key: ColumnConstraint; label: string; title: string }[] = [
  { key: 'PK', label: 'PK', title: 'Primary Key' },
  { key: 'FK', label: 'FK', title: 'Foreign Key' },
  { key: 'NOT NULL', label: 'NN', title: 'Not Null' },
  { key: 'UNIQUE', label: 'U', title: 'Unique' },
  { key: 'DEFAULT', label: 'D', title: 'Default' },
  { key: 'INDEX', label: 'IX', title: 'Index' },
]

const ColumnRow: React.FC<ColumnRowProps> = ({ column, onUpdate, onDelete }) => {
  const [name, setName] = useState(column.name)
  const [type, setType] = useState(column.type)

  useEffect(() => setName(column.name), [column.name])
  useEffect(() => setType(column.type), [column.type])

  const toggleConstraint = (c: ColumnConstraint) => {
    const has = column.constraints.includes(c)
    const next = has ? column.constraints.filter((x) => x !== c) : [...column.constraints, c]
    onUpdate({ constraints: next })
  }

  return (
    <div className="border border-line rounded-md p-2 flex flex-col gap-1.5 bg-surface-2/60">
      <div className="flex items-center gap-1.5">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            const v = name.trim()
            if (v && v !== column.name) onUpdate({ name: v })
            else setName(column.name)
          }}
          className="flex-1 min-w-0 px-1.5 py-1 text-[12px] font-mono border border-line rounded-sm bg-surface-1 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
        />
        <button onClick={onDelete} title="Remover coluna" className="text-ink-faint hover:text-danger px-1">
          x
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <input
          list={'types-' + column.id}
          value={type}
          onChange={(e) => setType(e.target.value)}
          onBlur={() => {
            const v = type.trim()
            if (v && v !== column.type) onUpdate({ type: v })
            else setType(column.type)
          }}
          className="flex-1 min-w-0 px-1.5 py-1 text-[11px] font-mono italic text-ink-muted border border-line rounded-sm bg-surface-1 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
          placeholder="tipo"
        />
        <datalist id={'types-' + column.id}>
          {COMMON_TYPES.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </div>

      <div className="flex items-center gap-1 flex-wrap">
        {CONSTRAINT_LIST.map((c) => {
          const active = column.constraints.includes(c.key)
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => toggleConstraint(c.key)}
              title={c.title}
              className={
                'text-[10px] px-1.5 py-0.5 rounded-sm border transition ' +
                (active
                  ? 'bg-indigo-600 text-on-accent border-indigo-600'
                  : 'bg-surface-1 text-ink-muted border-line hover:bg-surface-2')
              }
            >
              {c.label}
            </button>
          )
        })}
      </div>

      {column.constraints.includes('DEFAULT') && (
        <input
          value={column.defaultValue || ''}
          onChange={(e) => onUpdate({ defaultValue: e.target.value })}
          placeholder="valor default"
          className="w-full px-1.5 py-1 text-[11px] font-mono border border-line rounded-sm bg-surface-1 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
        />
      )}

      {column.constraints.includes('FK') && (
        <div className="flex items-center gap-1.5">
          <input
            value={column.referencesTable || ''}
            onChange={(e) => onUpdate({ referencesTable: e.target.value })}
            placeholder="tabela"
            className="flex-1 min-w-0 px-1.5 py-1 text-[11px] font-mono border border-line rounded-sm bg-surface-1 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
          />
          <span className="text-ink-faint text-xs">.</span>
          <input
            value={column.referencesColumn || ''}
            onChange={(e) => onUpdate({ referencesColumn: e.target.value })}
            placeholder="coluna"
            className="flex-1 min-w-0 px-1.5 py-1 text-[11px] font-mono border border-line rounded-sm bg-surface-1 focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
          />
        </div>
      )}
    </div>
  )
}

// =========================================================
// Group editor
// =========================================================
interface GroupEditorProps {
  groupId: string
  name: string
  color: string
  width: number
  height: number
  tableCount: number
  onUpdate: (u: { name?: string; color?: string; width?: number; height?: number }) => void
  onDelete: () => void
}

const GroupEditor: React.FC<GroupEditorProps> = ({
  name,
  color,
  width,
  height,
  tableCount,
  onUpdate,
  onDelete,
}) => {
  const [nameDraft, setNameDraft] = useState(name)
  const [widthDraft, setWidthDraft] = useState(String(width))
  const [heightDraft, setHeightDraft] = useState(String(height))

  useEffect(() => setNameDraft(name), [name])
  useEffect(() => setWidthDraft(String(width)), [width])
  useEffect(() => setHeightDraft(String(height)), [height])

  const commitWidth = () => {
    const n = parseInt(widthDraft, 10)
    if (!isNaN(n) && n >= 100 && n !== width) onUpdate({ width: n })
    else setWidthDraft(String(width))
  }

  const commitHeight = () => {
    const n = parseInt(heightDraft, 10)
    if (!isNaN(n) && n >= 100 && n !== height) onUpdate({ height: n })
    else setHeightDraft(String(height))
  }

  return (
    <div className="p-3 flex flex-col gap-3">
      <Field label="Nome do grupo">
        <input
          value={nameDraft}
          onChange={(e) => setNameDraft(e.target.value)}
          onBlur={() => {
            const v = nameDraft.trim()
            if (v && v !== name) onUpdate({ name: v })
            else setNameDraft(name)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
          }}
          className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
        />
      </Field>

      <Field label="Cor">
        <div className="flex items-center gap-2 flex-wrap">
          {GROUP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => onUpdate({ color: c })}
              title={c}
              className={
                'w-6 h-6 rounded-sm border transition ' +
                (color === c ? 'ring-2 ring-indigo-400 border-surface-1' : 'border-line')
              }
              style={{ background: c }}
            />
          ))}
          <input
            type="color"
            value={color}
            onChange={(e) => onUpdate({ color: e.target.value })}
            className="w-7 h-7 p-0 border border-line rounded-sm cursor-pointer"
            title="Cor customizada"
          />
        </div>
      </Field>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Largura (px)">
          <input
            type="number"
            min={100}
            step={10}
            value={widthDraft}
            onChange={(e) => setWidthDraft(e.target.value)}
            onBlur={commitWidth}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
            className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
          />
        </Field>
        <Field label="Altura (px)">
          <input
            type="number"
            min={100}
            step={10}
            value={heightDraft}
            onChange={(e) => setHeightDraft(e.target.value)}
            onBlur={commitHeight}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            }}
            className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
          />
        </Field>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <SizePreset label="S" onClick={() => onUpdate({ width: 400, height: 300 })} />
        <SizePreset label="M" onClick={() => onUpdate({ width: 700, height: 500 })} />
        <SizePreset label="L" onClick={() => onUpdate({ width: 1100, height: 700 })} />
      </div>

      <div className="text-[11px] text-ink-muted">{tableCount} tabela(s) no grupo</div>

      <button
        onClick={onDelete}
        className="mt-2 px-3 py-1.5 text-xs rounded-sm border border-danger/40 text-danger hover:bg-danger/10"
      >
        Excluir grupo
      </button>

      <p className="text-[11px] text-ink-faint leading-relaxed">
        Dica: tambem e possivel redimensionar o grupo arrastando as alcas nos cantos quando selecionado no
        canvas.
      </p>
    </div>
  )
}

const SizePreset: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <button
    onClick={onClick}
    className="px-2 py-1 text-xs rounded-sm border border-line text-ink-muted hover:bg-surface-2"
  >
    {label}
  </button>
)

const Field: React.FC<React.PropsWithChildren<{ label: string }>> = ({ label, children }) => (
  <label className="flex flex-col gap-1">
    <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">{label}</span>
    {children}
  </label>
)
