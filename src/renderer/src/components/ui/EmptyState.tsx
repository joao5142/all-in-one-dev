import type { ReactNode } from 'react'

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-ink-muted">
      <p className="text-sm font-medium text-ink">{title}</p>
      {children}
    </div>
  )
}
