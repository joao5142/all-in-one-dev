import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { cn } from '@/lib/cn'
import { useLayout } from './layout-store'

// eslint-disable-next-line react-refresh/only-export-components
export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

/**
 * A alça que muda a largura da caixa onde está (que precisa ser `relative`). O tamanho fica em
 * `useLayout`, na chave `id`; duplo clique volta ao padrão, e as setas do teclado também ajustam.
 */
export function ResizeHandle({
  id,
  label,
  side,
  size,
  min,
  max,
  className,
  onStart,
}: {
  id: string
  label: string
  /** De que lado fica a caixa: a alça vai na borda oposta. */
  side: 'left' | 'right'
  /** Sem ela, a largura é automática. */
  size?: number
  min: number
  max: number
  className?: string
  /** Antes de a largura começar a mudar. */
  onStart?: () => void
}) {
  const drag = useRef<{ x: number; size: number } | null>(null)

  // Medida na hora: a caixa pode estar no tamanho automático.
  const current = (e: { currentTarget: HTMLElement }) => e.currentTarget.parentElement?.offsetWidth ?? min
  const set = (v: number) => useLayout.getState().setSize(id, clamp(v, min, max))

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    onStart?.()
    drag.current = { x: e.clientX, size: current(e) }
    document.body.classList.add('is-resizing')
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const delta = e.clientX - drag.current.x
    set(drag.current.size + (side === 'left' ? delta : -delta))
  }
  const stop = () => {
    drag.current = null
    document.body.classList.remove('is-resizing')
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16
    if (/^(Arrow(Left|Right)|Home|End)$/.test(e.key)) onStart?.()
    const grow = side === 'left' ? 'ArrowRight' : 'ArrowLeft'
    const shrink = side === 'left' ? 'ArrowLeft' : 'ArrowRight'
    if (e.key === grow) set(current(e) + step)
    else if (e.key === shrink) set(current(e) - step)
    else if (e.key === 'Home') set(min)
    else if (e.key === 'End') set(max)
    else return
    e.preventDefault()
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Ajustar largura: ${label}`}
      aria-valuenow={size ?? min}
      aria-valuetext={size ? `${size} px` : 'automática'}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Arraste para ajustar · duplo clique volta ao padrão"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={() => useLayout.getState().reset(id)}
      onKeyDown={onKeyDown}
      className={cn(
        'resize-handle group absolute bottom-0 top-0 z-30 w-2 cursor-col-resize outline-hidden',
        side === 'left' ? '-right-1' : '-left-1',
        className,
      )}
    >
      <span className="pointer-events-none absolute bottom-0 left-1/2 top-0 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover:bg-hue/60 group-focus-visible:bg-hue group-active:bg-hue" />
    </div>
  )
}
