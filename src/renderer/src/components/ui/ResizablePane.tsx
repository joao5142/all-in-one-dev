import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { useLayout } from './layout-store'
import { ResizeHandle, clamp } from './ResizeHandle'

interface ResizablePaneProps {
  /** Chave para lembrar o tamanho, ex.: "notes.folders". */
  id: string
  /** De que lado da tela o painel fica: a alça vai na borda oposta. */
  side: 'left' | 'right'
  defaultSize: number
  min?: number
  max?: number
  /** Quanto o conteúdo ao lado precisa ter (px): numa janela estreita, o painel cede até `min`. */
  rest?: number
  /** Nome para leitores de tela, ex.: "pastas". */
  label: string
  /** Classes do conteúdo (flex, bordas, rolagem). */
  className?: string
  /** Classes da caixa de fora (ex.: "hidden xl:block" para esconder em telas pequenas). */
  outerClassName?: string
  style?: CSSProperties
  children: ReactNode
  as?: 'aside' | 'div' | 'nav' | 'section'
  'aria-label'?: string
}

/**
 * Painel com largura ajustável: arraste a borda para aumentar ou diminuir,
 * duplo clique na borda volta ao tamanho padrão. Setas do teclado também
 * ajustam quando a borda está em foco.
 */
export function ResizablePane({
  id,
  side,
  defaultSize,
  min = 160,
  max = 720,
  rest = 360,
  label,
  className,
  outerClassName,
  style,
  children,
  as: Tag = 'div',
  'aria-label': ariaLabel,
}: ResizablePaneProps) {
  const saved = useLayout((s) => s.sizes[id])
  const size = clamp(saved ?? defaultSize, min, max)
  return (
    // A alça fica fora do conteúdo: painéis com rolagem não a cortam.
    <Tag
      aria-label={ariaLabel}
      className={cn('relative flex-none', outerClassName)}
      style={{ ...style, width: size, minWidth: min, maxWidth: `calc(100% - ${rest}px)` }}
    >
      <div className={cn('h-full w-full', className)}>{children}</div>
      <ResizeHandle id={id} label={label} side={side} size={size} min={min} max={max} />
    </Tag>
  )
}
