import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Maximize, Minus, Plus } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

const MIN = 0.1
const MAX = 8

export interface PanZoomHandle {
  /** Cabe o conteúdo inteiro na área (sem passar de 100%). */
  fit: () => void
}

interface PanZoomProps {
  children: ReactNode
  className?: string
  /** Muda quando o conteúdo é outro (ex.: outro arquivo): ajusta à tela de novo. */
  resetKey?: string | null
}

/**
 * Área de desenho que se move e aproxima como nos diagramas de banco:
 * arrastar (ou Espaço + arrastar, ou botão do meio) move; Ctrl + rolagem
 * aproxima ou afasta onde está o mouse; a rolagem sozinha move.
 */
export const PanZoom = forwardRef<PanZoomHandle, PanZoomProps>(function PanZoom(
  { children, className, resetKey },
  ref,
) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ x: 0, y: 0, scale: 1 })
  const [space, setSpace] = useState(false)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null)
  /** O usuário moveu ou deu zoom: daí em diante o desenho fica onde ele deixou. */
  const touched = useRef(false)

  const fit = useCallback(() => {
    const b = box.current
    const c = content.current
    if (!b || !c) return
    const w = c.offsetWidth
    const h = c.offsetHeight
    if (!w || !h) return
    const pad = 32
    const scale = Math.min(1, (b.clientWidth - pad * 2) / w, (b.clientHeight - pad * 2) / h)
    setView({ scale, x: (b.clientWidth - w * scale) / 2, y: Math.max(pad, (b.clientHeight - h * scale) / 2) })
  }, [])
  useImperativeHandle(ref, () => ({ fit }), [fit])

  // Enquanto o usuário não mexer, o desenho fica ajustado à área (ao abrir, ao mudar de tamanho, ao redimensionar o painel).
  useEffect(() => {
    touched.current = false
    fit()
  }, [resetKey, fit])
  useEffect(() => {
    const c = content.current
    const b = box.current
    if (!c || !b) return
    const observer = new ResizeObserver(() => {
      if (!touched.current) fit()
    })
    observer.observe(c)
    observer.observe(b)
    return () => observer.disconnect()
  }, [fit])

  const zoomAt = useCallback((factor: number, px?: number, py?: number) => {
    const b = box.current
    if (!b) return
    touched.current = true
    setView((v) => {
      const scale = Math.min(MAX, Math.max(MIN, v.scale * factor))
      const cx = px ?? b.clientWidth / 2
      const cy = py ?? b.clientHeight / 2
      const k = scale / v.scale
      return { scale, x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k }
    })
  }, [])

  // Rolagem: com Ctrl aproxima/afasta no ponto do mouse; sem Ctrl, move. (passive: false para poder impedir a rolagem da página)
  useEffect(() => {
    const b = box.current
    if (!b) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = b.getBoundingClientRect()
      if (e.ctrlKey || e.metaKey)
        zoomAt(Math.exp(-e.deltaY * 0.0018), e.clientX - rect.left, e.clientY - rect.top)
      else {
        touched.current = true
        setView((v) => ({
          ...v,
          x: v.x - (e.shiftKey ? e.deltaY : e.deltaX),
          y: v.y - (e.shiftKey ? 0 : e.deltaY),
        }))
      }
    }
    b.addEventListener('wheel', onWheel, { passive: false })
    return () => b.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // Espaço solto em qualquer lugar encerra o modo mover.
  useEffect(() => {
    const up = (e: globalThis.KeyboardEvent) => e.code === 'Space' && setSpace(false)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', () => setSpace(false))
    return () => window.removeEventListener('keyup', up)
  }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.code === 'Space') {
      e.preventDefault()
      setSpace(true)
    } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
      e.preventDefault()
      zoomAt(1.2)
    } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
      e.preventDefault()
      zoomAt(1 / 1.2)
    } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
      e.preventDefault()
      touched.current = false
      fit()
    }
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return
    e.preventDefault()
    box.current?.focus()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y }
    touched.current = true
    setDragging(true)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }))
  }
  const stop = () => {
    drag.current = null
    setDragging(false)
  }

  return (
    <div className={cn('relative min-h-0 overflow-hidden', className)}>
      <div
        ref={box}
        tabIndex={0}
        role="region"
        aria-label="Área do desenho: arraste para mover, Ctrl + rolagem para aproximar"
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        className={cn(
          'absolute inset-0 outline-hidden',
          dragging ? 'cursor-grabbing' : space ? 'cursor-grab' : 'cursor-default',
        )}
      >
        <div
          ref={content}
          className="absolute left-0 top-0 w-max origin-top-left"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          {children}
        </div>
      </div>
      <div className="absolute right-3 top-3 z-10 flex items-center gap-0.5 rounded-lg border border-line bg-bg/90 p-0.5">
        <IconButton label="Afastar (Ctrl + rolagem)" onClick={() => zoomAt(1 / 1.2)}>
          <Minus size={14} />
        </IconButton>
        <button
          type="button"
          onClick={() => zoomAt(1 / view.scale)}
          title="Tamanho real"
          className="w-12 text-center font-mono text-xs text-ink-muted hover:text-ink"
        >
          {Math.round(view.scale * 100)}%
        </button>
        <IconButton label="Aproximar (Ctrl + rolagem)" onClick={() => zoomAt(1.2)}>
          <Plus size={14} />
        </IconButton>
        <IconButton
          label="Ajustar à tela (Ctrl+0)"
          onClick={() => {
            touched.current = false
            fit()
          }}
        >
          <Maximize size={13} />
        </IconButton>
      </div>
      <div className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-ink-faint">
        Arraste para mover · Ctrl + rolagem para zoom
      </div>
    </div>
  )
})
