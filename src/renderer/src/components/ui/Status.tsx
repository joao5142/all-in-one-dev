import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

export type StatusTone = 'ok' | 'warn' | 'danger' | 'muted'

const DOT: Record<StatusTone, string> = {
  ok: 'bg-ok',
  warn: 'bg-warn',
  danger: 'bg-danger',
  muted: 'bg-ink-faint',
}
const TEXT: Record<StatusTone, string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
  muted: 'text-ink-muted',
}

/** Indicador de estado: bolinha + texto. Verde, amarelo e vermelho só aparecem aqui. */
export function Status({
  tone,
  children,
  className,
}: {
  tone: StatusTone
  children: ReactNode
  className?: string
}) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-xs', TEXT[tone], className)}>
      <span className={cn('h-1.5 w-1.5 flex-none rounded-full', DOT[tone])} />
      {children}
    </span>
  )
}

/** Título pequeno de seção (substitui as caixas com título). */
export function SectionLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cn('text-xs font-semibold text-ink-faint', className)}>{children}</h2>
}
