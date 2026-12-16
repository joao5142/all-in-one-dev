import type { ReactNode } from 'react'

/** Uma linha de ajuste: rótulo à esquerda, controle no meio e ação opcional à direita. */
export function SettingRow({
  label,
  children,
  action,
}: {
  label: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex min-h-[36px] flex-wrap items-center gap-x-4 gap-y-1">
      <span className="w-[140px] flex-none text-ink-muted">{label}</span>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  )
}
