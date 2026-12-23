import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { STATUS_LABEL, type DocStatus } from '@shared/docs'
import { cn } from '@/lib/cn'
import { typeInfo } from './doc-types'

/** Selo do tipo (ADR, RFC…) na cor do tipo; as cores são as mesmas do PDF. */
export function TypeBadge({ type, className }: { type: string; className?: string }) {
  const info = typeInfo(type)
  return (
    <span
      title={info.name}
      style={{ '--doc-accent': info.accent, '--doc-text': info.text } as CSSProperties}
      className={cn(
        'doc-badge inline-flex h-[22px] min-w-[40px] flex-none items-center justify-center rounded-md px-1.5 font-mono text-[11px] font-bold',
        className,
      )}
    >
      {info.label}
    </span>
  )
}

const STATUS_DOT: Record<DocStatus, string> = {
  Draft: 'bg-ink-faint',
  Review: 'bg-warn',
  Approved: 'bg-ok',
  Rejected: 'bg-danger',
  Deprecated: 'border border-ink-faint',
}

/** Cor da situação escrita. */
// eslint-disable-next-line react-refresh/only-export-components
export const STATUS_TEXT: Record<DocStatus, string> = {
  Draft: 'text-ink-muted',
  Review: 'text-warn',
  Approved: 'text-ok',
  Rejected: 'text-danger',
  Deprecated: 'text-ink-muted',
}

export function StatusDot({ status, className }: { status: DocStatus; className?: string }) {
  return (
    <span
      role="img"
      aria-label={STATUS_LABEL[status]}
      title={STATUS_LABEL[status]}
      className={cn('h-[7px] w-[7px] flex-none rounded-full', STATUS_DOT[status], className)}
    />
  )
}

interface PopoverProps {
  /** Texto do botão. */
  label: ReactNode
  /** Nome para leitores de tela e dica. */
  title: string
  active?: boolean
  /** Largura da caixa (classe Tailwind). */
  width?: string
  children: (close: () => void) => ReactNode
}

/** Botão do cabeçalho do documento que abre uma caixa por cima do texto (Esc ou clique fora fecha). */
export function Popover({ label, title, active, width = 'w-[280px]', children }: PopoverProps) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  return (
    <div ref={box} className="relative flex-none">
      <button
        type="button"
        title={title}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium',
          open || active
            ? 'border-hue/50 bg-hue/10 text-ink'
            : 'border-line bg-surface-1 text-ink hover:border-ink-faint',
        )}
      >
        {label}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={title}
          className={cn(
            'absolute right-0 top-[calc(100%+6px)] z-40 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-bg p-3.5 text-[13px] shadow-2xl',
            width,
          )}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}
