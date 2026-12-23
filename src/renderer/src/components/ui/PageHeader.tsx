import type { ReactNode } from 'react'
import { MoreHorizontal, Search } from 'lucide-react'
import { useNav } from '@/app/nav-store'
import { useCurrentTool } from '@/app/tool-context'
import { cn } from '@/lib/cn'
import { IconButton } from './Button'
import { useContextMenu, type MenuEntry } from './context-menu'

interface PageHeaderProps {
  title: string
  /** O que está aberto: seletor, caminho, contagens. Fica logo depois do título. */
  context?: ReactNode
  /** Ações à direita. Regra do redesign: no máximo uma `primary` e uma comum. */
  actions?: ReactNode
  /** Ações raras, no menu "⋯". */
  menu?: MenuEntry[]
  className?: string
}

/**
 * Cabeçalho padrão de toda tela: título, contexto, busca e ações.
 * Mesma posição e mesma ordem em todas as ferramentas.
 */
export function PageHeader({ title, context, actions, menu, className }: PageHeaderProps) {
  const setPalette = useNav((s) => s.setPalette)
  const tool = useCurrentTool()
  const colored = tool && ['start', 'daily', 'business', 'tools'].includes(tool.group)
  const Icon = tool?.icon
  return (
    <header
      className={cn(
        'flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-6 py-3.5',
        className,
      )}
    >
      {colored && Icon && (
        <span
          aria-hidden="true"
          className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-hue/15"
        >
          <Icon size={15} strokeWidth={1.9} className="text-hue" />
        </span>
      )}
      <h1 className="text-lg font-semibold leading-tight">{title}</h1>
      {context && <div className="flex min-w-0 flex-wrap items-center gap-2">{context}</div>}
      <span className="flex-1" />
      <button
        type="button"
        onClick={() => setPalette(true)}
        className="flex h-8 items-center gap-2 rounded-lg border border-line px-2.5 text-[13px] text-ink-faint hover:border-ink-faint hover:text-ink-muted"
      >
        <Search size={14} />
        <span className="hidden xl:inline">Buscar ou ir para…</span>
        <span className="font-mono text-[11px]">Ctrl K</span>
      </button>
      {actions}
      {menu && menu.length > 0 && (
        <IconButton
          label="Mais ações"
          className="h-8 w-8"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect()
            useContextMenu.getState().show(Math.max(8, rect.right - 220), rect.bottom + 4, menu)
          }}
        >
          <MoreHorizontal size={16} />
        </IconButton>
      )}
    </header>
  )
}

/** Seletor discreto para o contexto do cabeçalho (projeto, arquivo, linguagem). */
export function HeaderSelect({
  label,
  value,
  onChange,
  children,
  className,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
  className?: string
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-8 max-w-[240px] rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] font-medium text-ink hover:border-ink-faint',
        className,
      )}
    >
      {children}
    </select>
  )
}
