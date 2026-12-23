import type { CSSProperties } from 'react'
import type { Front } from './plan-logic'

/**
 * As cores de uma categoria: `--front` (a cor), `--front-bg` (cartão), `--front-soft` (cartão já
 * feito) e `--front-text` (texto em cima do cartão). Cinza para o que não tem categoria.
 */
export const frontStyle = (front: Pick<Front, 'tone'> | undefined): CSSProperties =>
  ({
    '--front': front ? `var(--tag-${front.tone}-fg)` : 'rgb(var(--ink-faint))',
    '--front-bg': 'color-mix(in srgb, var(--front) 18%, rgb(var(--surface-1)))',
    '--front-soft': 'color-mix(in srgb, var(--front) 8%, rgb(var(--surface-1)))',
    '--front-text': 'color-mix(in srgb, var(--front) 68%, rgb(var(--ink)))',
  }) as CSSProperties
