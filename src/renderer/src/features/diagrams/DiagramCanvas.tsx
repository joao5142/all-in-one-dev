import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type {
  Connection,
  Node,
  Edge,
  NodeChangeset,
  EdgeChangeset,
  NodeTypes,
  EdgeTypes,
} from '@xyflow/react'
import {
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useEdgesState,
  Controls,
  Background,
  BackgroundVariant,
  MiniMap,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import { useDiagramStore } from './store/diagramStore'
import { TableNode } from './components/canvas/TableNode'
import { GroupNode } from './components/canvas/GroupNode'
import { RelationshipEdge } from './components/canvas/RelationshipEdge'
import { ContextMenu } from './components/TableContextMenu'
import { Sidebar } from './components/sidebar/Sidebar'
import { Toolbar } from './components/toolbar/Toolbar'
import { DiagramModeTabs } from './mermaid/DiagramModeTabs'
import { PropertiesPanel } from './components/panel/PropertiesPanel'
import { HistoryPanel } from './components/panel/HistoryPanel'
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts'
import { toast } from '@/lib/toast'
import { saveDiagram } from './diagram-actions'
import type { Table, Relationship, Group } from './types'

const nodeTypes: NodeTypes = {
  tableNode: TableNode,
  groupNode: GroupNode,
}
const edgeTypes: EdgeTypes = { relationshipEdge: RelationshipEdge }

function structuralSignature(tables: Table[], groups: Group[]): string {
  const ts = tables
    .map((t) => {
      const cols = t.columns
        .map((c) => c.id + ':' + c.name + ':' + c.type + ':' + c.constraints.join('|'))
        .join(',')
      return (
        t.id +
        '#' +
        t.name +
        '#' +
        (t.color || '') +
        '#' +
        (t.isView ? 1 : 0) +
        '#' +
        (t.groupId || '') +
        '#' +
        cols
      )
    })
    .join(';')
  const gs = groups.map((g) => g.id + '#' + g.name + '#' + g.color).join(';')
  return ts + '||' + gs
}

function buildNode(table: Table, idx: number, onContext: (e: React.MouseEvent, id: string) => void): Node {
  return {
    id: table.id,
    type: 'tableNode',
    position: table.position ?? { x: (idx % 4) * 340 + 40, y: Math.floor(idx / 4) * 320 + 40 },
    data: {
      ...table,
      onContext: (e: React.MouseEvent) => onContext(e, table.id),
    } as Record<string, unknown>,
    zIndex: 50,
  }
}

function buildGroupNode(g: Group): Node {
  return {
    id: g.id,
    type: 'groupNode',
    position: g.position ?? { x: 0, y: 0 },
    draggable: true,
    selectable: true,
    data: {
      name: g.name,
      color: g.color || '#f59e6b',
      width: g.width ?? 600,
      height: g.height ?? 400,
    },
    style: { width: g.width ?? 600, height: g.height ?? 400 },
    zIndex: 0,
  }
}

function relsToEdges(rels: Relationship[]): Edge[] {
  return rels.map((rel) => ({
    id: rel.id,
    source: rel.sourceTableId,
    target: rel.targetTableId,
    sourceHandle: rel.sourceColumnId + '-out',
    targetHandle: rel.targetColumnId + '-in',
    type: 'relationshipEdge',
    data: { ...rel } as Record<string, unknown>,
  }))
}

const AppContent: React.FC<{ active: boolean }> = ({ active }) => {
  const [contextMenu, setContextMenu] = useState<{
    x: number
    y: number
    tableId: string
  } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)

  const tables = useDiagramStore((s) => s.tables)
  const relationships = useDiagramStore((s) => s.relationships)
  const groups = useDiagramStore((s) => s.groups)
  const updateTable = useDiagramStore((s) => s.updateTable)
  const updateGroup = useDiagramStore((s) => s.updateGroup)
  const addRelationship = useDiagramStore((s) => s.addRelationship)
  const undoStore = useDiagramStore((s) => s.undo)
  const redoStore = useDiagramStore((s) => s.redo)
  const syncRev = useDiagramStore((s) => s.syncRev)

  const showToast = useCallback((msg: string) => toast.info(msg), [])

  const groupsRef = useRef(groups)
  groupsRef.current = groups
  const tablesRef = useRef(tables)
  tablesRef.current = tables
  const relationshipsRef = useRef(relationships)
  relationshipsRef.current = relationships

  const handleContext = useCallback((e: React.MouseEvent, tableId: string) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY, tableId })
  }, [])

  const initialNodes = useMemo<Node[]>(() => {
    return [...groups.map((g) => buildGroupNode(g)), ...tables.map((t, i) => buildNode(t, i, handleContext))]
    // Só na montagem: depois, os nós são sincronizados pelos efeitos abaixo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- idem
  const initialEdges = useMemo(() => relsToEdges(relationships), [])

  const [nodes, setNodes, onNodesChangeRaw] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChangeRaw] = useEdgesState(initialEdges)

  const signature = useMemo(() => structuralSignature(tables, groups), [tables, groups])

  useEffect(() => {
    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n]))
      const groupNodes: Node[] = groups.map((g) => {
        const p = prevMap.get(g.id)
        const base = buildGroupNode(g)
        if (p) {
          return {
            ...base,
            position: p.position ?? base.position,
            selected: p.selected,
            width: p.width ?? base.width,
            height: p.height ?? base.height,
            style: {
              ...base.style,
              width: (p.width as number | undefined) ?? (base.style as CSSProperties).width,
              height: (p.height as number | undefined) ?? (base.style as CSSProperties).height,
            },
          } as Node
        }
        return base
      })
      const tableNodes: Node[] = tables.map((t, i) => {
        const p = prevMap.get(t.id)
        const base = buildNode(t, i, handleContext)
        if (p) {
          return {
            ...base,
            position: p.position ?? base.position,
            selected: p.selected,
          }
        }
        return base
      })
      return [...groupNodes, ...tableNodes]
    })
    // Reage só a mudanças de estrutura (assinatura), não a cada movimento de nó.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature])

  const relsSignature = useMemo(
    () =>
      relationships
        .map((r) => r.id + r.sourceTableId + r.sourceColumnId + r.targetTableId + r.targetColumnId + r.type)
        .join(';'),
    [relationships],
  )
  const pendingSelectRef = useRef<string | null>(null)
  useEffect(() => {
    setEdges((prev) => {
      const prevSelected = new Map(prev.map((e) => [e.id, !!e.selected]))
      return relsToEdges(relationships).map((e) => ({
        ...e,
        selected: pendingSelectRef.current === e.id || prevSelected.get(e.id) === true,
      }))
    })
    pendingSelectRef.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reage só à assinatura das relações
  }, [relsSignature])

  const firstSyncRun = useRef(true)
  useEffect(() => {
    if (firstSyncRun.current) {
      firstSyncRun.current = false
      return
    }
    const curTables = tablesRef.current
    const curGroups = groupsRef.current
    const curRels = relationshipsRef.current
    setNodes([
      ...curGroups.map((g) => buildGroupNode(g)),
      ...curTables.map((t, i) => buildNode(t, i, handleContext)),
    ])
    setEdges(relsToEdges(curRels))
  }, [syncRev, setNodes, setEdges, handleContext])

  const onNodesChange = useCallback(
    (changes: NodeChangeset) => {
      onNodesChangeRaw(changes)
      for (const change of changes) {
        if (change.type === 'position' && change.position && !change.dragging) {
          const isGroup = groupsRef.current.some((g) => g.id === change.id)
          if (isGroup) updateGroup(change.id, { position: change.position })
          else updateTable(change.id, { position: change.position })
        } else if (change.type === 'dimensions' && change.dimensions && !change.resizing) {
          const isGroup = groupsRef.current.some((g) => g.id === change.id)
          if (isGroup) {
            updateGroup(change.id, {
              width: Math.round(change.dimensions.width),
              height: Math.round(change.dimensions.height),
            })
          }
        } else if (change.type === 'select') {
          if (change.selected) setSelectedId(change.id)
          else setSelectedId((cur) => (cur === change.id ? null : cur))
        } else if (change.type === 'remove') {
          setSelectedId((cur) => (cur === change.id ? null : cur))
        }
      }
    },
    [onNodesChangeRaw, updateTable, updateGroup],
  )

  const onEdgesChange = useCallback((changes: EdgeChangeset) => onEdgesChangeRaw(changes), [onEdgesChangeRaw])

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return
      const newId = 'rel-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
      const rel: Relationship = {
        id: newId,
        sourceTableId: connection.source,
        sourceColumnId: (connection.sourceHandle ?? '').replace('-out', ''),
        targetTableId: connection.target,
        targetColumnId: (connection.targetHandle ?? '').replace('-in', ''),
        type: 'one-to-many',
      }
      pendingSelectRef.current = newId
      addRelationship(rel)
    },
    [addRelationship],
  )

  const handleSave = useCallback(() => void saveDiagram(), [])
  const handleSaveAs = useCallback(() => void saveDiagram(true), [])

  const handleUndo = useCallback(() => {
    const ok = undoStore()
    if (ok) showToast('Desfeito')
  }, [undoStore, showToast])

  const handleRedo = useCallback(() => {
    const ok = redoStore()
    if (ok) showToast('Refeito')
  }, [redoStore, showToast])

  useGlobalShortcuts({
    enabled: active,
    onSave: handleSave,
    onSaveAs: handleSaveAs,
    onUndo: handleUndo,
    onRedo: handleRedo,
  })

  const handlePaneClick = useCallback(() => {
    setContextMenu(null)
    setSelectedId(null)
  }, [])

  const closePanel = useCallback(() => {
    setSelectedId(null)
    setNodes((nds) => nds.map((n) => (n.selected ? { ...n, selected: false } : n)))
  }, [setNodes])

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-bg">
      <Toolbar onOpenHistory={() => setHistoryOpen(true)} />
      <DiagramModeTabs />
      <div className="relative flex min-h-0 flex-1">
        <Sidebar
          onFocusNode={(id) => {
            setSelectedId(id)
            setNodes((nds) => nds.map((n) => ({ ...n, selected: n.id === id })))
          }}
          onImportResult={(msg) => showToast(msg)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <div className="flex-1 flex min-h-0">
            <div className="flex-1 relative min-w-0">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onPaneClick={handlePaneClick}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                minZoom={0.1}
                maxZoom={2.5}
                deleteKeyCode="Delete"
                proOptions={{ hideAttribution: true }}
                defaultEdgeOptions={{ type: 'relationshipEdge' }}
                selectionOnDrag={false}
                panOnDrag
                elevateNodesOnSelect
              >
                <Background variant={BackgroundVariant.Dots} color="rgb(var(--line))" gap={18} size={1.2} />
                <Controls
                  position="bottom-right"
                  style={{
                    backgroundColor: 'rgb(var(--surface-1))',
                    border: '1px solid rgb(var(--line))',
                    borderRadius: '8px',
                    overflow: 'hidden',
                  }}
                />
                <MiniMap
                  position="bottom-left"
                  pannable
                  zoomable
                  nodeColor={(n) => {
                    if (n.type === 'groupNode') {
                      const d = n.data as { color?: string }
                      return d?.color || '#f59e6b'
                    }
                    return 'rgb(var(--accent))'
                  }}
                  maskColor="rgb(var(--bg) / 0.65)"
                />
              </ReactFlow>

              {contextMenu && (
                <ContextMenu
                  x={contextMenu.x}
                  y={contextMenu.y}
                  tableId={contextMenu.tableId}
                  onClose={() => setContextMenu(null)}
                />
              )}
            </div>

            <PropertiesPanel selectedId={selectedId} onClose={closePanel} />
          </div>
        </div>

        <HistoryPanel open={historyOpen} onClose={() => setHistoryOpen(false)} />
      </div>
    </div>
  )
}

/** Editor de diagramas (vindo do SqlDraw). `active`: a ferramenta está na tela. */
export const DiagramCanvas: React.FC<{ active: boolean }> = ({ active }) => (
  <ReactFlowProvider>
    <AppContent active={active} />
  </ReactFlowProvider>
)
