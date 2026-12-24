import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useContextMenu, type MenuEntry } from './context-menu'

const PANEL =
  'fixed z-90 min-w-[200px] overflow-y-auto rounded-lg border border-line bg-surface-1 p-1 shadow-2xl'

export function ContextMenuHost() {
  const { x, y, items, hide } = useContextMenu()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!items) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) hide()
    }
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && hide()
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', hide)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', hide)
    }
  }, [items, hide])

  if (!items) return null
  return (
    <div ref={ref}>
      <Panel key={`${x}:${y}`} entries={items} left={x} top={y} onDone={hide} focusFirst />
    </div>
  )
}

function Panel({
  entries,
  left,
  top,
  flipFrom,
  focusFirst,
  onDone,
  onBack,
}: {
  entries: MenuEntry[]
  left: number
  top: number
  /** Submenu: borda esquerda do menu de origem, para abrir do outro lado se faltar espaço. */
  flipFrom?: number
  focusFirst?: boolean
  onDone: () => void
  /** Fecha só este submenu. */
  onBack?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState({ left, top })
  const [open, setOpen] = useState<{ index: number; rect: DOMRect; keyboard: boolean } | null>(null)

  // Medido depois de montar: o menu cabe na janela, qualquer que seja o tamanho dele.
  useLayoutEffect(() => {
    const { offsetWidth: w, offsetHeight: h } = ref.current!
    const fits = left + w <= window.innerWidth - 8
    setAt({
      left: fits ? left : Math.max(8, flipFrom !== undefined ? flipFrom - w + 4 : window.innerWidth - w - 8),
      top: Math.max(8, Math.min(top, window.innerHeight - h - 8)),
    })
  }, [left, top, flipFrom])
  useEffect(() => {
    if (focusFirst) ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [focusFirst])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    e.stopPropagation()
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button:not(:disabled)')]
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown') buttons[(i + 1) % buttons.length]?.focus()
    else if (e.key === 'ArrowUp') buttons[(i - 1 + buttons.length) % buttons.length]?.focus()
    else if (e.key === 'ArrowLeft' && onBack) onBack()
    else if (e.key === 'Escape') onDone()
    else return
    e.preventDefault()
  }

  const sub = open ? entries[open.index] : null
  return (
    <>
      <div
        ref={ref}
        role="menu"
        onKeyDown={onKeyDown}
        style={{ ...at, maxHeight: window.innerHeight - 16 }}
        className={PANEL}
      >
        {entries.map((item, i) => {
          if (item === 'separator') return <div key={i} className="my-1 h-px bg-line" />
          const show = (el: HTMLElement, keyboard: boolean) =>
            setOpen({ index: i, rect: el.getBoundingClientRect(), keyboard })
          return (
            <button
              key={i}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              aria-haspopup={item.items ? 'menu' : undefined}
              aria-expanded={item.items ? open?.index === i : undefined}
              onMouseEnter={(e) => (item.items ? show(e.currentTarget, false) : setOpen(null))}
              onKeyDown={(e) => {
                if (e.key !== 'ArrowRight' || !item.items) return
                e.preventDefault()
                e.stopPropagation()
                show(e.currentTarget, true)
              }}
              onClick={(e) => {
                if (item.items) return show(e.currentTarget, e.detail === 0)
                onDone()
                item.onSelect?.()
              }}
              className={cn(
                'flex w-full items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2 focus:bg-surface-2 focus:outline-hidden disabled:opacity-40',
                item.danger ? 'text-danger' : 'text-ink',
                open?.index === i && 'bg-surface-2',
              )}
            >
              <span className="flex w-4 justify-center text-ink-muted">{item.icon}</span>
              <span className="max-w-[320px] flex-1 truncate">{item.label}</span>
              {item.hint && <span className="pl-6 text-xs text-ink-muted">{item.hint}</span>}
              {item.items && <ChevronRight size={14} className="text-ink-muted" />}
            </button>
          )
        })}
      </div>
      {open && sub && sub !== 'separator' && sub.items && (
        <Panel
          key={open.index}
          entries={sub.items}
          left={open.rect.right - 2}
          top={open.rect.top - 5}
          flipFrom={open.rect.left}
          focusFirst={open.keyboard}
          onDone={onDone}
          onBack={() => {
            setOpen(null)
            ref.current?.querySelector<HTMLButtonElement>('[aria-expanded="true"]')?.focus()
          }}
        />
      )}
    </>
  )
}
