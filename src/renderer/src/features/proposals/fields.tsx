import { useEffect, useState } from 'react'
import { formatMoney, parseMoney } from '@shared/hours'
import { cn } from '@/lib/cn'

export const INPUT =
  'h-[34px] w-full rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] outline-hidden focus:border-ink-faint disabled:opacity-60'

interface ValueInputProps {
  value: number | null
  onChange: (value: number | null) => void
  label?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  /** Sem a caixa: dentro da folha, o campo é só o texto. */
  bare?: boolean
}

/** Campo de valor em reais: aceita "1.968,50", "1968.5" ou "82"; confere ao sair do campo. */
export function MoneyInput({
  value,
  onChange,
  label,
  placeholder = 'R$ 0,00',
  disabled,
  className,
  bare,
}: ValueInputProps) {
  const shown = value === null ? '' : formatMoney(value)
  const [text, setText] = useState(shown)
  const [bad, setBad] = useState(false)
  useEffect(() => setText(shown), [shown])
  return (
    <input
      aria-label={label}
      aria-invalid={bad || undefined}
      inputMode="decimal"
      disabled={disabled}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value)
        setBad(false)
      }}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        try {
          const parsed = parseMoney(text)
          onChange(parsed)
          setText(parsed === null ? '' : formatMoney(parsed))
        } catch {
          setBad(true)
        }
      }}
      className={cn(
        !bare && INPUT,
        !bare && 'text-right font-mono',
        bad && (bare ? 'text-danger underline' : 'border-danger'),
        className,
      )}
    />
  )
}

const numberText = (n: number | null): string => (n === null ? '' : String(n).replace('.', ','))

/** Número simples (horas, semanas, %): aceita vírgula ou ponto. */
export function NumberInput({
  value,
  onChange,
  label,
  placeholder,
  disabled,
  className,
  bare,
}: ValueInputProps) {
  const shown = numberText(value)
  const [text, setText] = useState(shown)
  const [bad, setBad] = useState(false)
  useEffect(() => setText(shown), [shown])
  return (
    <input
      aria-label={label}
      aria-invalid={bad || undefined}
      inputMode="decimal"
      disabled={disabled}
      value={text}
      placeholder={placeholder}
      onChange={(e) => {
        setText(e.target.value)
        setBad(false)
      }}
      onFocus={(e) => e.target.select()}
      onBlur={() => {
        const t = text.trim().replace(',', '.')
        if (!t) return onChange(null)
        const n = Number(t)
        if (!Number.isFinite(n) || n < 0) return setBad(true)
        onChange(Math.round(n * 100) / 100)
      }}
      className={cn(
        !bare && INPUT,
        !bare && 'text-right font-mono',
        bad && (bare ? 'text-danger underline' : 'border-danger'),
        className,
      )}
    />
  )
}
