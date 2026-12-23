import type { CSSProperties } from 'react'
import type { EmailAccount } from '@shared/email'

/** Cores escuras o bastante para o desenho branco por cima. */
export const ACCOUNT_COLORS = [
  { label: 'Índigo', color: '#4338ca' },
  { label: 'Verde', color: '#0f7a62' },
  { label: 'Âmbar', color: '#b45309' },
  { label: 'Azul', color: '#1d5fb8' },
  { label: 'Vinho', color: '#a8344f' },
  { label: 'Roxo', color: '#6d43d6' },
  { label: 'Petróleo', color: '#0b6f82' },
  { label: 'Grafite', color: '#3f4654' },
]

/** A cara de uma conta. Sem ícone nem imagem, mostra a primeira letra do nome. */
export interface AccountLook {
  icon?: string
  /** PNG pequeno, em data:. Vale mais que o ícone. */
  image?: string
  /** Posição em ACCOUNT_COLORS. */
  color?: number
}

/** Cor de cada conta: a escolhida, ou a primeira que nenhuma outra usa. */
export function accountColors(
  accounts: EmailAccount[],
  looks: Record<string, AccountLook>,
): Record<string, string> {
  const chosen = new Set(accounts.map((a) => looks[a.id]?.color))
  const free = ACCOUNT_COLORS.map((_, i) => i).filter((i) => !chosen.has(i))
  let next = 0
  return Object.fromEntries(
    accounts.map((a, order) => {
      const index = looks[a.id]?.color ?? free[next++] ?? order % ACCOUNT_COLORS.length
      return [a.id, (ACCOUNT_COLORS[index] ?? ACCOUNT_COLORS[0]!).color]
    }),
  )
}

/** Fundo claro com a letra na cor da conta, legível nos temas claros e escuros. */
export const tintStyle = (color: string): CSSProperties => ({
  background: `color-mix(in srgb, ${color} 16%, rgb(var(--surface-1)))`,
  color: `color-mix(in srgb, ${color} 60%, rgb(var(--ink)))`,
})
