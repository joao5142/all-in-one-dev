import { cn } from '@/lib/cn'
import { useToasts } from '@/lib/toast'

const COLORS = { success: 'border-ok/40', error: 'border-danger/50', info: 'border-line' }

export function Toaster() {
  const items = useToasts((s) => s.items)
  const dismiss = useToasts((s) => s.dismiss)
  return (
    <div aria-live="polite" className="pointer-events-none fixed bottom-4 right-4 z-100 flex flex-col gap-2">
      {items.map((t) =>
        t.action ? (
          <div
            key={t.id}
            role="status"
            className={cn(
              'pointer-events-auto flex max-w-md items-center gap-3 rounded-lg border bg-surface-2 py-2 pl-4 pr-2 text-[13px] shadow-xl',
              COLORS[t.kind],
            )}
          >
            <span className="min-w-0 flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => {
                dismiss(t.id)
                t.action!.run()
              }}
              className="flex-none rounded-md bg-hue px-2.5 py-1 text-xs font-semibold text-on-accent hover:brightness-110"
            >
              {t.action.label}
            </button>
            <button
              type="button"
              aria-label="Dispensar"
              onClick={() => dismiss(t.id)}
              className="flex-none rounded-sm p-1 text-ink-faint hover:text-ink"
            >
              ×
            </button>
          </div>
        ) : (
          <button
            key={t.id}
            type="button"
            onClick={() => dismiss(t.id)}
            className={cn(
              'pointer-events-auto max-w-sm rounded-lg border bg-surface-2 px-4 py-2.5 text-left text-[13px] shadow-xl',
              COLORS[t.kind],
              t.kind === 'error' && 'text-danger',
            )}
          >
            {t.message}
          </button>
        ),
      )}
    </div>
  )
}
