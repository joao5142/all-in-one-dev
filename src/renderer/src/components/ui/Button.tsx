import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { cn } from '@/lib/cn'

type Variant = 'default' | 'primary' | 'hue' | 'outline' | 'ghost' | 'danger'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  /** Cor de destaque para `primary` (padrão: cor da ferramenta atual via CSS var). */
  icon?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}

const VARIANTS: Record<Variant, string> = {
  default: 'bg-surface-2 border-line text-ink hover:bg-surface-3',
  primary: 'border-transparent text-on-accent font-semibold bg-accent hover:brightness-110',
  /** Ação principal na cor da ferramenta (use pouco: uma por tela). */
  hue: 'border-transparent text-on-accent font-semibold bg-hue hover:brightness-110',
  outline: 'bg-transparent border-line text-ink hover:bg-surface-2',
  ghost: 'bg-transparent border-transparent text-ink-muted hover:bg-surface-2 hover:text-ink',
  danger: 'bg-surface-2 border-line text-danger hover:bg-danger/10',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'md', icon, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        size === 'lg' ? 'h-11 px-5 text-[14px]' : size === 'md' ? 'h-8 px-3 text-[13px]' : 'h-7 px-2 text-xs',
        VARIANTS[variant],
        className,
      )}
      {...rest}
    >
      {icon}
      {children}
    </button>
  )
})

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string
  children: ReactNode
}

/** Botão só com ícone: sempre tem `aria-label` e dica. */
export function IconButton({ label, className, children, type = 'button', ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex h-7 w-7 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-2 hover:text-ink disabled:opacity-40',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
}
