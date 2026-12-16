import { useRef, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { useLayout } from './layout-store'

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

interface ResizablePaneProps {
  /** Chave para lembrar o tamanho, ex.: "notes.folders". */
  id: string
  /** De que lado da tela o painel fica: a alça vai na borda oposta. */
  side: 'left' | 'right'
  defaultSize: number
  min?: number
  max?: number
  /** Nome para leitores de tela, ex.: "pastas". */
  label: string
  /** Classes do conteúdo (flex, bordas, rolagem). */
  className?: string
  /** Classes da caixa de fora (ex.: "hidden xl:block" para esconder em telas pequenas). */
  outerClassName?: string
  style?: CSSProperties
  children: ReactNode
  as?: 'aside' | 'div' | 'nav' | 'section'
  'aria-label'?: string
}

/**
 * Painel com largura ajustável: arraste a borda para aumentar ou diminuir,
 * duplo clique na borda volta ao tamanho padrão. Setas do teclado também
 * ajustam quando a borda está em foco.
 */
export function ResizablePane({
  id,
  side,
  defaultSize,
  min = 160,
  max = 720,
  label,
  className,
  outerClassName,
  style,
  children,
  as: Tag = 'div',
  'aria-label': ariaLabel,
}: ResizablePaneProps) {
  const saved = useLayout((s) => s.sizes[id])
  const size = clamp(saved ?? defaultSize, min, max)
  const drag = useRef<{ x: number; size: number } | null>(null)

  const set = (v: number) => useLayout.getState().setSize(id, clamp(v, min, max))

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, size }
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
    const grow = side === 'left' ? 'ArrowRight' : 'ArrowLeft'
    const shrink = side === 'left' ? 'ArrowLeft' : 'ArrowRight'
    if (e.key === grow) set(size + step)
    else if (e.key === shrink) set(size - step)
    else if (e.key === 'Home') set(min)
    else if (e.key === 'End') set(max)
    else return
    e.preventDefault()
  }

  return (
    // A alça fica fora do conteúdo: painéis com rolagem não a cortam.
    <Tag
      aria-label={ariaLabel}
      className={cn('relative flex-none', outerClassName)}
      style={{ ...style, width: size }}
    >
      <div className={cn('h-full w-full', className)}>{children}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Ajustar largura: ${label}`}
        aria-valuenow={size}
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
        )}
      >
        <span className="pointer-events-none absolute bottom-0 left-1/2 top-0 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover:bg-hue/60 group-focus-visible:bg-hue group-active:bg-hue" />
      </div>
    </Tag>
  )
}
