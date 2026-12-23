import { useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { useContextMenu } from './context-menu'

export function ContextMenuHost() {
  const { x, y, items, hide } = useContextMenu()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!items) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) hide()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide()
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', hide)
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', hide)
    }
  }, [items, hide])

  if (!items) return null
  const left = Math.min(x, window.innerWidth - 230)
  const top = Math.max(8, Math.min(y, window.innerHeight - items.length * 32 - 16))

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left, top, maxHeight: window.innerHeight - top - 8 }}
      className="fixed z-90 min-w-[200px] overflow-y-auto rounded-lg border border-line bg-surface-1 p-1 shadow-2xl"
    >
      {items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} className="my-1 h-px bg-line" />
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              hide()
              item.onSelect()
            }}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2 focus:bg-surface-2 focus:outline-hidden disabled:opacity-40',
              item.danger ? 'text-danger' : 'text-ink',
            )}
          >
            <span className="flex w-4 justify-center text-ink-muted">{item.icon}</span>
            <span className="flex-1">{item.label}</span>
            {item.hint && <span className="pl-6 text-xs text-ink-muted">{item.hint}</span>}
          </button>
        ),
      )}
    </div>
  )
}
