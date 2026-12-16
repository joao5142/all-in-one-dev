import React, { useState } from 'react'
import type { Edge, EdgeProps } from '@xyflow/react'
import { BaseEdge, EdgeLabelRenderer, Position, getBezierPath, useReactFlow } from '@xyflow/react'
import type { Relationship, RelationshipType } from '../../types'
import { useDiagramStore } from '../../store/diagramStore'

export type RelationshipEdgeData = Relationship & {
  [key: string]: unknown
}

export type RelationshipFlowEdge = Edge<RelationshipEdgeData, 'relationshipEdge'>

type Cardinality = 'one' | 'many'

const TYPE_OPTIONS: { type: RelationshipType; label: string; title: string }[] = [
  { type: 'one-to-one', label: '1:1', title: 'Um para um' },
  { type: 'one-to-many', label: '1:N', title: 'Um para muitos' },
  { type: 'many-to-one', label: 'N:1', title: 'Muitos para um' },
  { type: 'many-to-many', label: 'N:N', title: 'Muitos para muitos' },
]

export const RelationshipEdge: React.FC<EdgeProps<RelationshipFlowEdge>> = (props) => {
  const { id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, selected, data } = props
  const { setEdges } = useReactFlow()
  const [hovered, setHovered] = useState(false)
  const updateRelationship = useDiagramStore((s) => s.updateRelationship)
  const deleteRelationship = useDiagramStore((s) => s.deleteRelationship)

  const relType: RelationshipType = (data?.type as RelationshipType | undefined) ?? 'one-to-many'
  const [sourceCard, targetCard] = cardinalityFromType(relType)

  const srcPos = sourcePosition ?? Position.Right
  const tgtPos = targetPosition ?? Position.Left

  const MARKER_GAP = 22
  const srcOffset = offsetFromHandle(sourceX, sourceY, srcPos, MARKER_GAP)
  const tgtOffset = offsetFromHandle(targetX, targetY, tgtPos, MARKER_GAP)

  const [path] = getBezierPath({
    sourceX: srcOffset.x,
    sourceY: srcOffset.y,
    sourcePosition: srcPos,
    targetX: tgtOffset.x,
    targetY: tgtOffset.y,
    targetPosition: tgtPos,
    curvature: 0.35,
  })

  const handleDelete = (event: React.MouseEvent) => {
    event.stopPropagation()
    event.preventDefault()
    deleteRelationship(id)
    setEdges((edges) => edges.filter((e) => e.id !== id))
  }

  const handleSetType = (event: React.MouseEvent, newType: RelationshipType) => {
    event.stopPropagation()
    event.preventDefault()
    updateRelationship(id, { type: newType })
  }

  // Cores do tema (variáveis CSS): por isso vão em `style`, e não no atributo `stroke` do SVG.
  const color = selected || hovered ? 'rgb(var(--accent))' : 'rgb(var(--ink-faint))'
  const strokeWidth = selected ? 2.4 : hovered ? 2.2 : 1.75

  const srcStubD = 'M ' + sourceX + ' ' + sourceY + ' L ' + srcOffset.x + ' ' + srcOffset.y
  const tgtStubD = 'M ' + targetX + ' ' + targetY + ' L ' + tgtOffset.x + ' ' + tgtOffset.y

  const showToolbar = selected
  const mx = (sourceX + targetX) / 2
  const my = (sourceY + targetY) / 2

  return (
    <g onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <path d={path} fill="none" stroke="transparent" strokeWidth={10} />
      <path d={srcStubD} fill="none" stroke="transparent" strokeWidth={10} />
      <path d={tgtStubD} fill="none" stroke="transparent" strokeWidth={10} />

      <path
        d={srcStubD}
        fill="none"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        style={{ stroke: color, transition: 'stroke 120ms ease' }}
      />
      <path
        d={tgtStubD}
        fill="none"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        style={{ stroke: color, transition: 'stroke 120ms ease' }}
      />

      <BaseEdge
        id={id}
        path={path}
        style={{
          stroke: color,
          strokeWidth,
          strokeLinecap: 'round',
          transition: 'stroke 120ms ease, stroke-width 120ms ease',
        }}
      />

      <CrowFoot x={sourceX} y={sourceY} position={srcPos} cardinality={sourceCard} color={color} />
      <CrowFoot x={targetX} y={targetY} position={tgtPos} cardinality={targetCard} color={color} />

      {showToolbar && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: 'translate(-50%, -140%) translate(' + mx + 'px, ' + my + 'px)',
              pointerEvents: 'all',
              zIndex: 1000,
            }}
            className="nodrag nopan"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            <EdgeToolbar currentType={relType} onSetType={handleSetType} onDelete={handleDelete} />
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

function cardinalityFromType(type: RelationshipType): [Cardinality, Cardinality] {
  switch (type) {
    case 'one-to-one':
      return ['one', 'one']
    case 'one-to-many':
      return ['one', 'many']
    case 'many-to-one':
      return ['many', 'one']
    case 'many-to-many':
      return ['many', 'many']
    default:
      return ['one', 'many']
  }
}

function offsetFromHandle(x: number, y: number, pos: Position, dist: number): { x: number; y: number } {
  switch (pos) {
    case Position.Right:
      return { x: x + dist, y }
    case Position.Left:
      return { x: x - dist, y }
    case Position.Top:
      return { x, y: y - dist }
    case Position.Bottom:
      return { x, y: y + dist }
    default:
      return { x: x + dist, y }
  }
}

function rotationForPosition(pos: Position): number {
  switch (pos) {
    case Position.Right:
      return 0
    case Position.Bottom:
      return 90
    case Position.Left:
      return 180
    case Position.Top:
      return 270
    default:
      return 0
  }
}

const CrowFoot: React.FC<{
  x: number
  y: number
  position: Position
  cardinality: Cardinality
  color: string
}> = ({ x, y, position, cardinality, color }) => {
  const rotation = rotationForPosition(position)
  const transform = 'translate(' + x + ', ' + y + ') rotate(' + rotation + ')'
  return (
    <g pointerEvents="none" transform={transform} style={{ transition: 'stroke 120ms ease' }}>
      {cardinality === 'one' ? (
        <g style={{ stroke: color }} strokeWidth={1.8} strokeLinecap="round" fill="none">
          <line x1={10} y1={-6} x2={10} y2={6} />
        </g>
      ) : (
        <g style={{ stroke: color }} strokeWidth={1.8} strokeLinecap="round" fill="none">
          <line x1={6} y1={-5} x2={6} y2={5} />
          <line x1={16} y1={0} x2={6} y2={-7} />
          <line x1={16} y1={0} x2={6} y2={0} />
          <line x1={16} y1={0} x2={6} y2={7} />
        </g>
      )}
    </g>
  )
}

const EdgeToolbar: React.FC<{
  currentType: RelationshipType
  onSetType: (event: React.MouseEvent, type: RelationshipType) => void
  onDelete: (event: React.MouseEvent) => void
}> = ({ currentType, onSetType, onDelete }) => {
  return (
    <div
      className="flex items-center gap-1 bg-surface-1 rounded-md border border-line shadow-lg px-1.5 py-1"
      style={{ fontFamily: 'ui-sans-serif, system-ui, sans-serif' }}
    >
      {TYPE_OPTIONS.map((opt) => {
        const active = opt.type === currentType
        return (
          <button
            key={opt.type}
            title={opt.title}
            onClick={(e) => onSetType(e, opt.type)}
            className={
              'text-[11px] font-mono px-2 py-0.5 rounded-sm transition ' +
              (active ? 'bg-indigo-600 text-on-accent' : 'text-ink hover:bg-surface-2')
            }
          >
            {opt.label}
          </button>
        )
      })}
      <div className="w-px h-4 bg-surface-3 mx-0.5" />
      <button
        title="Remover relacionamento"
        onClick={onDelete}
        className="text-[11px] text-red-500 hover:bg-danger/10 rounded-sm px-1.5 py-0.5 flex items-center"
      >
        <svg
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        >
          <path d="M6 6 L18 18 M6 18 L18 6" />
        </svg>
      </button>
    </div>
  )
}
