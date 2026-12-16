import React from 'react'
import type { NodeProps } from '@xyflow/react'
import { NodeResizer } from '@xyflow/react'

export interface GroupNodeData {
  name: string
  color: string
  width: number
  height: number
  [key: string]: unknown
}

function hexToRgba(hex: string, alpha: number) {
  const h = hex.replace('#', '')
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  const r = parseInt(full.substring(0, 2), 16)
  const g = parseInt(full.substring(2, 4), 16)
  const b = parseInt(full.substring(4, 6), 16)
  if (isNaN(r) || isNaN(g) || isNaN(b)) return 'rgba(245, 158, 107, ' + alpha + ')'
  return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + alpha + ')'
}

export const GroupNode: React.FC<NodeProps> = ({ data, selected }) => {
  const d = data as GroupNodeData
  const color = d.color || '#f59e6b'

  // A area preenchida do grupo recebe pointer-events: none para que cliques no
  // meio do grupo passem para as tabelas que estao visualmente em cima.
  // So o header e as bordas do resizer interceptam cliques.
  return (
    <div
      className="relative rounded-lg w-full h-full"
      style={{
        background: hexToRgba(color, 0.18),
        border: '2px solid ' + color,
        pointerEvents: 'none',
      }}
    >
      <div style={{ pointerEvents: 'auto' }}>
        <NodeResizer
          isVisible={!!selected}
          color={color}
          minWidth={160}
          minHeight={120}
          handleStyle={{
            width: 10,
            height: 10,
            borderRadius: 2,
            background: 'rgb(var(--surface-1))',
            border: '1.5px solid ' + color,
          }}
          lineStyle={{
            borderColor: color,
            borderStyle: 'dashed',
            borderWidth: 1,
          }}
        />
      </div>

      <div
        className="absolute top-0 left-0 right-0 rounded-t-md px-3 py-1 text-white text-xs font-semibold flex items-center gap-2 cursor-grab"
        style={{ background: color, pointerEvents: 'auto' }}
      >
        <span className="opacity-80">[grupo]</span>
        <span className="truncate">{d.name}</span>
      </div>
    </div>
  )
}
