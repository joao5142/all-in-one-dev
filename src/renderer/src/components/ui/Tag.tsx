import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { tagTone } from '@/lib/tag-tone'

/** Etiqueta de tag com o tom dela. Use `as="button"` quando for clicável (filtro). */
export function Tag({
  name,
  children,
  active,
  onClick,
  className,
  size = 'md',
}: {
  name: string
  children?: ReactNode
  active?: boolean
  onClick?: () => void
  className?: string
  size?: 'sm' | 'md'
}) {
  const classes = cn(
    `tag-tone-${tagTone(name)}`,
    'inline-flex flex-none items-center whitespace-nowrap rounded-full font-medium',
    size === 'sm' ? 'h-5 px-1.5 text-[11px]' : 'h-[22px] px-2 text-xs',
    active && 'ring-1 ring-current',
    onClick && 'cursor-pointer hover:brightness-95',
    className,
  )
  const content = children ?? `#${name.replace(/^#/, '')}`
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={active} className={classes}>
      {content}
    </button>
  ) : (
    <span className={classes}>{content}</span>
  )
}
