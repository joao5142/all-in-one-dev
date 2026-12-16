import { PanelLeft, PanelRight } from 'lucide-react'
import { cn } from '@/lib/cn'
import { IconButton } from './Button'
import { useLayout, usePaneVisible } from './layout-store'

/** Botão de esconder e mostrar um painel lateral; o estado fica salvo entre aberturas. */
export function PaneToggle({
  id,
  side,
  label,
  shortcut,
  className,
}: {
  id: string
  side: 'left' | 'right'
  /** O que o painel mostra, ex.: "as pastas". */
  label: string
  shortcut?: string
  className?: string
}) {
  const visible = usePaneVisible(id)
  const Icon = side === 'left' ? PanelLeft : PanelRight
  const text = `${visible ? 'Esconder' : 'Mostrar'} ${label}${shortcut ? ` (${shortcut})` : ''}`
  return (
    <IconButton
      label={text}
      aria-pressed={visible}
      onClick={() => useLayout.getState().toggleHidden(id)}
      className={cn('h-8 w-8', visible && 'border border-line bg-surface-2 text-ink', className)}
    >
      <Icon size={16} />
    </IconButton>
  )
}
