import type { CSSProperties } from 'react'
import type { Front } from './plan-logic'

/** Cor da frente como variável `--front` (cinza para tarefa sem frente). */
export const frontStyle = (front: Pick<Front, 'tone'> | undefined): CSSProperties =>
  ({ '--front': front ? `var(--tag-${front.tone}-fg)` : 'rgb(var(--ink-faint))' }) as CSSProperties
