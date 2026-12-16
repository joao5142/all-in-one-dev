import { useMemo, useState, type ReactNode } from 'react'
import { Copy } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/clipboard'
import { AREA, attempt } from './shared'

export function Title({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div>
      <h2 className="text-base font-semibold">{children}</h2>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  )
}

export function Output({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-line bg-surface-1 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-ink-faint">{label}</div>
        <div className={cn('whitespace-pre-wrap break-all text-[13px]', mono && 'font-mono')}>
          {value || '—'}
        </div>
      </div>
      <IconButton label={`Copiar ${label}`} disabled={!value} onClick={() => void copyText(value)}>
        <Copy size={14} />
      </IconButton>
    </div>
  )
}

export const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">
    {children}
  </p>
)

export function Segmented<T extends string>({
  label,
  value,
  onChange,
  items,
}: {
  label: string
  value: T
  onChange: (v: T) => void
  items: Array<[T, string]>
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex h-8 overflow-hidden rounded-lg border border-line"
    >
      {items.map(([id, text]) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={cn(
            'whitespace-nowrap px-3 text-[13px]',
            value === id ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-muted hover:text-ink',
          )}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export function Sizes({
  label,
  value,
  onChange,
  sizes,
}: {
  label: string
  value: number
  onChange: (n: number) => void
  sizes: number[]
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1.5">
      {sizes.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          onClick={() => onChange(n)}
          className={cn(
            'h-7 min-w-[38px] rounded-md border px-1.5 font-mono text-xs',
            value === n ? 'border-hue bg-hue/15 font-semibold' : 'border-line hover:border-ink-faint',
          )}
        >
          {n}
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  label,
  on,
  onChange,
}: {
  label: string
  on: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 border-b border-line py-2">
      <span className="flex-1">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'relative h-5 w-[34px] flex-none rounded-full transition-colors peer-focus-visible:outline-solid peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-hue',
          on ? 'bg-hue' : 'bg-surface-3',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all',
            on ? 'left-[16px]' : 'left-0.5',
          )}
        />
      </span>
    </label>
  )
}

/** Painel "texto de um lado, resultado do outro" com dois sentidos (codificar e decodificar). */
export function TwoWay({
  title,
  hint,
  encode,
  decode,
  extra,
}: {
  title: string
  hint?: string
  encode: (t: string) => string
  decode: (t: string) => string
  extra?: ReactNode
}) {
  const [text, setText] = useState('')
  const [direction, setDirection] = useState<'encode' | 'decode'>('encode')
  const result = useMemo(
    () => (text ? attempt(() => (direction === 'encode' ? encode(text) : decode(text))) : null),
    [text, direction, encode, decode],
  )
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Title hint={hint}>{title}</Title>
        <span className="flex-1" />
        {extra}
        <Segmented
          label="Sentido"
          value={direction}
          onChange={setDirection}
          items={[
            ['encode', 'Codificar'],
            ['decode', 'Decodificar'],
          ]}
        />
      </div>
      <textarea
        aria-label="Texto de entrada"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Cole ou digite o texto"
        className={AREA}
        spellCheck={false}
      />
      {result && !result.ok && <Problem>{result.error}</Problem>}
      <Output label="Resultado" value={result?.ok ? result.value : ''} />
    </>
  )
}
