import React, { useEffect, useRef, useState } from 'react'
import { useDiagramStore } from '../store/diagramStore'

interface ContextMenuProps {
  x: number
  y: number
  tableId: string
  onClose: () => void
}

const ICON_SIZE = 14

const IconPlus: React.FC = () => (
  <svg
    width={ICON_SIZE}
    height={ICON_SIZE}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
  >
    <path d="M12 5 L12 19 M5 12 L19 12" />
  </svg>
)
const IconEdit: React.FC = () => (
  <svg
    width={ICON_SIZE}
    height={ICON_SIZE}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
  </svg>
)
const IconCopy: React.FC = () => (
  <svg
    width={ICON_SIZE}
    height={ICON_SIZE}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <rect x="9" y="9" width="12" height="12" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)
const IconEye: React.FC = () => (
  <svg
    width={ICON_SIZE}
    height={ICON_SIZE}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
)
const IconExport: React.FC = () => (
  <svg
    width={ICON_SIZE}
    height={ICON_SIZE}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
)
const IconTrash: React.FC = () => (
  <svg
    width={ICON_SIZE}
    height={ICON_SIZE}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    <path d="M10 11v6M14 11v6" />
  </svg>
)

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, tableId, onClose }) => {
  const [showAddColumn, setShowAddColumn] = useState(false)
  const [showRename, setShowRename] = useState(false)
  const [newColumnName, setNewColumnName] = useState('')
  const [newColumnType, setNewColumnType] = useState('VARCHAR(255)')
  const [renameValue, setRenameValue] = useState('')

  const { tables, deleteTable, duplicateTable, toggleTableView, renameTable, addColumn } = useDiagramStore()

  const table = tables.find((t) => t.id === tableId)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showAddColumn) setShowAddColumn(false)
        else if (showRename) setShowRename(false)
        else onClose()
      }
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [onClose, showAddColumn, showRename])

  const handleAddColumn = () => {
    if (newColumnName && table) {
      const column = {
        id: 'col-' + tableId + '-' + Date.now(),
        name: newColumnName,
        type: newColumnType,
        constraints: [],
      }
      addColumn(tableId, column)
      setNewColumnName('')
      setNewColumnType('VARCHAR(255)')
      setShowAddColumn(false)
      onClose()
    }
  }

  const handleOpenRename = () => {
    setRenameValue(table?.name || '')
    setShowRename(true)
  }

  const handleConfirmRename = () => {
    if (renameValue && table && renameValue !== table.name) {
      renameTable(tableId, renameValue)
    }
    setShowRename(false)
    onClose()
  }

  const handleExportTableSql = () => {
    if (!table) return
    let sql = 'CREATE TABLE ' + table.name + ' (\n'
    const columnDefs: string[] = []
    for (const col of table.columns) {
      let colDef = '  ' + col.name + ' ' + col.type
      if (col.constraints.includes('PK')) colDef += ' PRIMARY KEY'
      if (col.constraints.includes('NOT NULL')) colDef += ' NOT NULL'
      if (col.constraints.includes('UNIQUE')) colDef += ' UNIQUE'
      if (col.constraints.includes('DEFAULT') && col.defaultValue) {
        colDef += ' DEFAULT ' + col.defaultValue
      }
      columnDefs.push(colDef)
    }
    for (const col of table.columns) {
      if (col.constraints.includes('FK') && col.referencesTable && col.referencesColumn) {
        columnDefs.push(
          '  FOREIGN KEY (' +
            col.name +
            ') REFERENCES ' +
            col.referencesTable +
            '(' +
            col.referencesColumn +
            ')',
        )
      }
    }
    sql += columnDefs.join(',\n') + '\n);'
    navigator.clipboard.writeText(sql)
    onClose()
  }

  if (!table) return null

  const menuW = 220
  const menuH = 280
  const safeX = Math.min(x, window.innerWidth - menuW - 8)
  const safeY = Math.min(y, window.innerHeight - menuH - 8)

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault()
          onClose()
        }}
      />

      <div
        ref={menuRef}
        className="fixed z-50 rounded-lg shadow-xl bg-surface-1 border border-line py-1 min-w-[200px]"
        style={{
          left: safeX + 'px',
          top: safeY + 'px',
          fontFamily: 'ui-sans-serif, system-ui, sans-serif',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-3 py-1.5 text-[10px] uppercase tracking-wider text-ink-faint font-semibold border-b border-line mb-1 truncate">
          {table.name}
        </div>

        <MenuItem icon={<IconPlus />} label="Adicionar coluna" onClick={() => setShowAddColumn(true)} />
        <MenuItem icon={<IconEdit />} label="Renomear tabela" onClick={handleOpenRename} />
        <MenuItem
          icon={<IconCopy />}
          label="Duplicar tabela"
          onClick={() => {
            duplicateTable(tableId)
            onClose()
          }}
        />
        <MenuItem
          icon={<IconEye />}
          label={table.isView ? 'Converter em tabela' : 'Converter em view'}
          onClick={() => {
            toggleTableView(tableId)
            onClose()
          }}
        />
        <MenuItem icon={<IconExport />} label="Exportar como SQL" onClick={handleExportTableSql} />

        <div className="border-t border-line my-1" />

        <MenuItem
          icon={<IconTrash />}
          label="Remover tabela"
          danger
          onClick={() => {
            deleteTable(tableId)
            onClose()
          }}
        />
      </div>

      {showAddColumn && (
        <Modal onClose={() => setShowAddColumn(false)} title="Adicionar coluna">
          <input
            type="text"
            autoFocus
            placeholder="Nome da coluna"
            value={newColumnName}
            onChange={(e) => setNewColumnName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddColumn()
            }}
            className="w-full px-3 py-2 bg-surface-2 border border-line text-ink rounded-sm mb-3 focus:outline-hidden focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400"
          />
          <input
            type="text"
            placeholder="Tipo (ex: VARCHAR(255))"
            value={newColumnType}
            onChange={(e) => setNewColumnType(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddColumn()
            }}
            className="w-full px-3 py-2 bg-surface-2 border border-line text-ink rounded-sm mb-4 focus:outline-hidden focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400"
          />
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => setShowAddColumn(false)}
              className="px-4 py-1.5 text-ink bg-surface-2 hover:bg-surface-3 rounded-sm transition-colors text-sm"
            >
              Cancelar
            </button>
            <button
              onClick={handleAddColumn}
              className="px-4 py-1.5 text-on-accent bg-indigo-600 hover:brightness-110 rounded-sm transition-colors text-sm font-medium"
            >
              Adicionar
            </button>
          </div>
        </Modal>
      )}

      {showRename && (
        <Modal onClose={() => setShowRename(false)} title="Renomear tabela">
          <input
            type="text"
            autoFocus
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirmRename()
            }}
            className="w-full px-3 py-2 bg-surface-2 border border-line text-ink rounded-sm mb-4 focus:outline-hidden focus:ring-2 focus:ring-indigo-400 focus:border-indigo-400"
          />
          <div className="flex gap-2 justify-end">
            <button
              onClick={() => setShowRename(false)}
              className="px-4 py-1.5 text-ink bg-surface-2 hover:bg-surface-3 rounded-sm transition-colors text-sm"
            >
              Cancelar
            </button>
            <button
              onClick={handleConfirmRename}
              className="px-4 py-1.5 text-on-accent bg-indigo-600 hover:brightness-110 rounded-sm transition-colors text-sm font-medium"
            >
              Renomear
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

const MenuItem: React.FC<{
  icon: React.ReactNode
  label: string
  onClick: () => void
  danger?: boolean
}> = ({ icon, label, onClick, danger }) => (
  <button
    onClick={onClick}
    className={
      'w-full px-3 py-1.5 text-left text-[13px] flex items-center gap-2.5 rounded-sm mx-1 transition-colors ' +
      (danger ? 'text-danger hover:bg-danger/10' : 'text-ink hover:bg-accent/10 hover:text-indigo-300')
    }
    style={{ width: 'calc(100% - 8px)' }}
  >
    <span className={danger ? 'text-red-500' : 'text-ink-faint'}>{icon}</span>
    <span>{label}</span>
  </button>
)

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({
  title,
  onClose,
  children,
}) => (
  <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/40" onClick={onClose}>
    <div
      className="bg-surface-1 rounded-lg shadow-xl border border-line p-5 w-96"
      style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
      onClick={(e) => e.stopPropagation()}
    >
      <h2 className="text-ink text-base font-semibold mb-4">{title}</h2>
      {children}
    </div>
  </div>
)
