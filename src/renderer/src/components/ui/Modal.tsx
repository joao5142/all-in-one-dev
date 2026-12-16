import { useEffect, useRef, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/cn'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: string
  /** Ícone ao lado do título (formulários longos). */
  icon?: ReactNode
  /** Uma linha sob o título dizendo para que serve a janela. */
  subtitle?: string
  /** À esquerda no rodapé (ex.: o resultado de um teste). */
  footerStart?: ReactNode
  /**
   * Corpo que rola por dentro, com título e rodapé fixos: para formulários que
   * podem passar da altura da tela.
   */
  scroll?: boolean
}

/** Janela modal acessível baseada em <dialog>: Esc fecha, foco fica preso dentro. */
export function Modal({
  title,
  onClose,
  children,
  footer,
  width = 'max-w-md',
  icon,
  subtitle,
  footerStart,
  scroll,
}: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const el = ref.current
    if (el && !el.open) el.showModal()
  }, [])

  const dialogProps = {
    ref,
    'aria-label': title,
    onCancel: (e: React.SyntheticEvent) => {
      e.preventDefault()
      onClose()
    },
    onMouseDown: (e: React.MouseEvent) => {
      if (e.target === ref.current) onClose()
    },
  }

  if (!scroll && !icon && !subtitle && !footerStart) {
    return (
      <dialog
        {...dialogProps}
        className={cn(
          'w-full rounded-xl border border-line bg-surface-1 p-0 text-ink shadow-2xl backdrop:bg-black/60',
          width,
        )}
      >
        <div className="flex flex-col gap-4 p-5">
          <h2 className="text-base font-semibold">{title}</h2>
          {children}
          {footer && <div className="flex justify-end gap-2">{footer}</div>}
        </div>
      </dialog>
    )
  }

  return (
    <dialog
      {...dialogProps}
      className={cn(
        'max-h-[92vh] w-full overflow-hidden rounded-2xl border border-line bg-surface-1 p-0 text-ink shadow-2xl backdrop:bg-black/60',
        width,
      )}
    >
      <div className="flex max-h-[92vh] flex-col">
        <header className="flex flex-none items-center gap-3 px-5 pb-3 pt-4">
          {icon && (
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] bg-hue/15 text-hue">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-bold leading-tight">{title}</h2>
            {subtitle && <p className="text-[12.5px] text-ink-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            aria-label="Fechar"
            onClick={onClose}
            className="flex h-8 w-8 flex-none items-center justify-center rounded-lg text-ink-muted hover:bg-surface-2 hover:text-ink"
          >
            <X size={16} />
          </button>
        </header>
        <div className={cn('min-h-0 flex-1 px-5 pb-5 pt-1', scroll && 'overflow-y-auto')}>{children}</div>
        {(footer || footerStart) && (
          <footer className="flex flex-none items-center gap-2 border-t border-line bg-surface-2/60 px-5 py-3">
            <div className="min-w-0 flex-1">{footerStart}</div>
            {footer}
          </footer>
        )}
      </div>
    </dialog>
  )
}
