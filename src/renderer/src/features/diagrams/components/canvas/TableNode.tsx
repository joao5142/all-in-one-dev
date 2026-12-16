import React, { useState } from 'react'
import type { NodeProps, Node } from '@xyflow/react'
import { Handle, Position } from '@xyflow/react'
import type { Table } from '../../types'

export type TableNodeData = Table & {
  onContext?: (event: React.MouseEvent) => void
  [key: string]: unknown
}

export type TableFlowNode = Node<TableNodeData, 'tableNode'>

const HEADER_COLORS = ['#ec4899', '#06b6d4', '#8b5cf6', '#f59e0b', '#10b981', '#ef4444', '#3b82f6', '#f97316']

function pickColor(seed: string): string {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0
  return HEADER_COLORS[Math.abs(hash) % HEADER_COLORS.length]
}

function constraintBadge(c: string): { label: string; title: string; className: string } {
  switch (c) {
    case 'UNIQUE':
      return {
        label: 'U',
        title: 'Unique',
        className: 'bg-purple-500/15 text-purple-300 border-purple-500/50',
      }
    case 'NOT NULL':
      return { label: 'NN', title: 'Not Null', className: 'bg-danger/10 text-danger border-danger/40' }
    case 'DEFAULT':
      return { label: 'D', title: 'Default', className: 'bg-surface-2 text-ink-muted border-line' }
    case 'INDEX':
      return { label: 'IX', title: 'Index', className: 'bg-ok/10 text-green-300 border-ok/40' }
    default:
      return { label: c, title: c, className: 'bg-surface-2 text-ink-muted border-line' }
  }
}

export const TableNode: React.FC<NodeProps<TableFlowNode>> = (props) => {
  const { data, selected } = props
  const color = data.color || pickColor(data.id + data.name)
  const [hovered, setHovered] = useState(false)
  const showHandles = hovered || selected

  return (
    <div
      onContextMenu={data.onContext}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={
        'bg-surface-1 rounded-md shadow-md overflow-visible w-64 border transition-shadow ' +
        (selected ? 'border-indigo-500 ring-2 ring-indigo-500/40 shadow-lg' : 'border-line')
      }
      style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
    >
      <div
        className="px-3 py-2 text-white font-semibold text-[13px] flex items-center justify-between rounded-t-md"
        style={{ backgroundColor: color }}
      >
        <div className="flex items-center gap-2 truncate">
          <span className="truncate">{data.name}</span>
        </div>
        {data.isView && <span className="text-[10px] bg-black/25 px-1.5 py-0.5 rounded-sm">VIEW</span>}
      </div>

      <div className="divide-y divide-line rounded-b-md overflow-visible">
        {data.columns.length === 0 ? (
          <div className="px-3 py-2 text-ink-faint text-xs italic">no columns</div>
        ) : (
          data.columns.map((column) => {
            const isPK = column.constraints.includes('PK')
            const isFK = column.constraints.includes('FK')
            return (
              <div
                key={column.id}
                className="group/col relative px-3 py-1.5 flex items-center justify-between gap-2 hover:bg-accent/10 transition-colors"
              >
                <Handle
                  type="target"
                  position={Position.Left}
                  id={column.id + '-in'}
                  className="connection-dot"
                  style={handleStyle('left', showHandles)}
                />

                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  {isPK || isFK ? (
                    <span className="flex items-center gap-0.5 shrink-0">
                      {isPK && (
                        <span title="Primary Key" className="text-yellow-500 text-[11px] font-bold">
                          PK
                        </span>
                      )}
                      {isFK && (
                        <span title="Foreign Key" className="text-indigo-500 text-[11px] font-bold">
                          FK
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="inline-block w-3.5" />
                  )}
                  <span
                    className={
                      'text-[12px] font-mono truncate ' + (isPK ? 'font-semibold text-ink' : 'text-ink')
                    }
                  >
                    {column.name}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[11px] font-mono text-ink-faint italic">{column.type}</span>
                  {column.constraints
                    .filter((c) => c !== 'PK' && c !== 'FK')
                    .slice(0, 2)
                    .map((c) => {
                      const b = constraintBadge(c)
                      return (
                        <span
                          key={column.id + '-' + c}
                          title={b.title}
                          className={'text-[9px] px-1 rounded-sm border ' + b.className}
                        >
                          {b.label}
                        </span>
                      )
                    })}
                </div>

                <Handle
                  type="source"
                  position={Position.Right}
                  id={column.id + '-out'}
                  className="connection-dot"
                  style={handleStyle('right', showHandles)}
                />
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

function handleStyle(side: 'left' | 'right', visible: boolean): React.CSSProperties {
  const offset = -6
  return {
    width: 10,
    height: 10,
    borderRadius: 9999,
    background: visible ? '#818cf8' : '#3a4057',
    border: '2px solid #151821',
    boxShadow: visible ? '0 0 0 2px rgba(99,102,241,0.25)' : 'none',
    opacity: visible ? 1 : 0,
    transition: 'opacity 120ms ease, background 120ms ease, box-shadow 120ms ease, transform 120ms ease',
    [side]: offset,
    pointerEvents: visible ? 'auto' : 'none',
    zIndex: 20,
  } as React.CSSProperties
}
