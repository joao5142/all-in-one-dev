import type { DragEvent } from 'react'
import { create } from 'zustand'
import { arrange, moveGroup, moveTool, useMenu, type MenuGroup, type MenuTarget } from './menu-store'
import { toolById, type ToolId } from './tools'

type Dragged = { tool: ToolId } | { group: string }
type Over = MenuTarget | { beforeGroup: string }

/** O arraste em andamento, igual na lateral e em Ajustes. */
export const useMenuDrag = create<{ dragged: Dragged | null; over: Over | null }>(() => ({
  dragged: null,
  over: null,
}))

const end = (): void => useMenuDrag.setState({ dragged: null, over: null })
const point = (e: DragEvent, over: Over): void => {
  e.preventDefault()
  e.stopPropagation()
  e.dataTransfer.dropEffect = 'move'
  if (JSON.stringify(useMenuDrag.getState().over) !== JSON.stringify(over)) useMenuDrag.setState({ over })
}

export function moveToolTo(id: ToolId, to: MenuTarget): void {
  const before = useMenu.getState().groups
  const next = moveTool(before, id, to)
  const home = next.find((g) => g.tools.includes(id))
  const same = before.find((g) => g.tools.includes(id))?.id === home?.id
  arrange(next, `${toolById(id).label} ${same ? 'mudou de lugar' : `foi para ${home?.name}`}`)
}

function drop(e: DragEvent): void {
  const { dragged, over } = useMenuDrag.getState()
  if (!dragged) return
  e.preventDefault()
  e.stopPropagation()
  end()
  if (!over) return
  if ('tool' in dragged) {
    if (!('beforeGroup' in over)) moveToolTo(dragged.tool, over)
  } else if ('beforeGroup' in over) {
    const { groups } = useMenu.getState()
    const name = groups.find((g) => g.id === dragged.group)?.name
    arrange(moveGroup(groups, dragged.group, over.beforeGroup), `${name} mudou de lugar`)
  }
}

export const dragSource = (dragged: Dragged) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.stopPropagation()
    e.dataTransfer.setData('text/plain', '')
    e.dataTransfer.effectAllowed = 'move'
    // Mudar a tela no mesmo instante cancelaria o arraste no Chromium.
    setTimeout(() => useMenuDrag.setState({ dragged }), 0)
  },
  onDragEnd: end,
})

/** Soltar em cima de uma tela: antes ou depois dela, conforme a metade. */
export const toolDrop = (tool: ToolId) => ({
  onDragOver: (e: DragEvent) => {
    const { dragged } = useMenuDrag.getState()
    if (!dragged || !('tool' in dragged)) return
    const r = e.currentTarget.getBoundingClientRect()
    point(e, { tool, after: e.clientY > r.top + r.height / 2 })
  },
  onDrop: drop,
})

/** Soltar no título: um grupo toma o lugar dele; uma tela vira a primeira (`first`) ou vai para o fim. */
export const groupDrop = (group: MenuGroup, first?: ToolId) => ({
  onDragOver: (e: DragEvent) => {
    const { dragged } = useMenuDrag.getState()
    if (!dragged) return
    if ('group' in dragged) point(e, { beforeGroup: group.id })
    else point(e, first ? { tool: first, after: false } : { group: group.id })
  },
  onDrop: drop,
})
