import { cn } from '@/lib/cn'

export interface TabItem<T extends string> {
  id: T
  label: string
  badge?: number | string
}

interface TabsProps<T extends string> {
  items: Array<TabItem<T>>
  value: T
  onChange: (id: T) => void
  className?: string
}

export function Tabs<T extends string>({ items, value, onChange, className }: TabsProps<T>) {
  return (
    <div role="tablist" className={cn('flex flex-wrap gap-5 border-b border-line px-6', className)}>
      {items.map((item) => {
        const active = item.id === value
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              '-mb-px h-10 border-b-2 text-[13px] transition-colors',
              active
                ? 'border-hue font-semibold text-ink'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            {item.label}
            {item.badge !== undefined && (
              <span className="ml-1.5 rounded-full bg-surface-2 px-1.5 text-[11px] text-ink-muted">
                {item.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
