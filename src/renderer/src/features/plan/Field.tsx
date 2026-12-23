import type { ReactNode } from 'react'

/** Sem largura nem altura: para campos dentro de uma linha. */
export const INPUT_BASE =
  'min-w-0 rounded-lg border border-line bg-bg text-[13px] text-ink outline-none focus:border-ink-faint'

export const INPUT = `${INPUT_BASE} h-9 w-full px-3`

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs text-ink-muted">{label}</span>
      {children}
    </label>
  )
}
