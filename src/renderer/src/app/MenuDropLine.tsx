import { useMenuDrag } from './menu-drag'
import type { ToolId } from './tools'

/** A linha que mostra onde o item arrastado vai cair. */
export function MenuDropLine({ tool, group }: { tool?: ToolId; group?: string }) {
  const side = useMenuDrag(({ over }) => {
    if (!over) return null
    if ('beforeGroup' in over) return group === over.beforeGroup ? 'top' : null
    return 'tool' in over && tool === over.tool ? (over.after ? 'bottom' : 'top') : null
  })
  if (!side) return null
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute left-1 right-1 z-10 h-[3px] rounded-full bg-accent ${side === 'top' ? '-top-0.5' : '-bottom-0.5'}`}
    />
  )
}
