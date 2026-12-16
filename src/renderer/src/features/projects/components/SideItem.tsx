import { cn } from '@/lib/cn'

export function SideItem({
  label,
  count,
  active,
  onClick,
  onContextMenu,
}: {
  label: string
  count: number
  active: boolean
  onClick: () => void
  onContextMenu?: (e: React.MouseEvent) => void
}) {
  return (
    <button
      type="button"
      aria-current={active ? 'true' : undefined}
      onClick={onClick}
      onContextMenu={onContextMenu}
      title={onContextMenu ? 'Botão direito: renomear ou tirar pastas' : undefined}
      className={cn(
        'flex h-8 items-center gap-2 rounded-lg px-2.5 text-left',
        active ? 'bg-hue/10 font-semibold' : 'hover:bg-surface-2/60',
      )}
    >
      <span className="min-w-0 flex-1 truncate">{label}</span>
      <span className="font-mono text-xs text-ink-faint">{count}</span>
    </button>
  )
}
