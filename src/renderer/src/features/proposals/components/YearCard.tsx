import { ChevronLeft, ChevronRight } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { compactMoney, type YearFigures } from '../proposal-view'
import { MONTHS, short } from '../proposals-ui'

/** Altura, em px, da barra mais alta. */
const PLOT = 196
/** Só cabe um valor dentro da barra a partir desta altura. */
const LABEL_FITS = 24

/** O que foi aprovado no ano, mês a mês, e o que ainda pode entrar. */
export function YearCard({
  figures,
  year,
  years,
  month,
  today,
  onYear,
  onMonth,
}: {
  figures: YearFigures
  year: string
  /** Do mais novo para o mais antigo. */
  years: string[]
  month: number | null
  today: string
  onYear: (year: string) => void
  onMonth: (month: number | null) => void
}) {
  const { months, total, pending, approved, decided } = figures
  const now = today.startsWith(year) ? Number(today.slice(5, 7)) - 1 : null
  const at = years.indexOf(year)
  const max = Math.max(1, ...months.map((v, i) => v + (i === now ? pending : 0)))
  const px = (v: number): number => (v > 0 ? Math.max(4, Math.round((v / max) * PLOT)) : 0)

  return (
    <section
      aria-label={`Aprovado em ${year}`}
      className="flex min-w-0 flex-col rounded-2xl border border-line bg-surface-1 px-7 pb-4 pt-6"
    >
      <div className="flex flex-wrap items-start gap-x-9 gap-y-3">
        <div className="min-w-[210px] flex-1">
          <div className="flex h-7 items-center gap-1 text-[13px] text-ink-muted">
            <span>Aprovado em {month === null ? year : `${MONTHS[month]} de ${year}`}</span>
            {years.length > 1 && (
              <>
                <IconButton
                  label="Ano anterior"
                  disabled={at === years.length - 1}
                  onClick={() => onYear(years[at + 1]!)}
                >
                  <ChevronLeft size={15} />
                </IconButton>
                <IconButton label="Ano seguinte" disabled={at <= 0} onClick={() => onYear(years[at - 1]!)}>
                  <ChevronRight size={15} />
                </IconButton>
              </>
            )}
          </div>
          <div className="text-[40px] font-semibold leading-tight tracking-tight tabular-nums">
            {short(month === null ? total : months[month]!)}
          </div>
        </div>
        {decided > 0 && (
          <Figure
            value={`${approved.length} de ${decided}`}
            label={decided === 1 ? 'proposta aceita' : 'propostas aceitas'}
          />
        )}
        {pending > 0 && <Figure value={short(pending)} label="ainda podem entrar" className="text-warn" />}
      </div>

      {total + pending === 0 && (
        <p className="m-auto max-w-[300px] pt-6 text-center text-[13px] text-ink-muted">
          Quando um cliente aprovar uma proposta, o valor entra aqui, no mês da aprovação.
        </p>
      )}
      <div
        role="group"
        aria-label={`Valor aprovado por mês em ${year}`}
        className="mt-auto grid grid-cols-12 items-end gap-2 pt-5"
      >
        {months.map((value, i) => {
          const open = i === now ? pending : 0
          const height = px(value)
          const inside = open > 0 && height >= LABEL_FITS
          const label = `${MONTHS[i]}: ${value ? short(value) : 'nada aprovado'}${open ? `, ${short(open)} esperando resposta` : ''}`
          return (
            <button
              key={i}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={month === i}
              disabled={!value}
              onClick={() => onMonth(month === i ? null : i)}
              className={cn(
                'group flex min-w-0 flex-col items-stretch rounded-md text-center disabled:cursor-default',
                month !== null && month !== i && 'opacity-45',
              )}
            >
              <span
                className={cn(
                  'pb-1 text-[11px] font-semibold tabular-nums',
                  open ? 'text-warn' : 'text-ink-muted',
                )}
              >
                {open ? `+${compactMoney(open)}` : value ? compactMoney(value) : ''}
              </span>
              {open > 0 && (
                <span
                  style={{
                    height: px(open),
                    background:
                      'repeating-linear-gradient(135deg, rgb(var(--warn) / 0.16) 0 5px, rgb(var(--warn) / 0.05) 5px 10px)',
                  }}
                  className="mb-[3px] rounded-md border-[1.5px] border-dashed border-warn transition-[height] duration-300 motion-reduce:transition-none"
                />
              )}
              <span
                style={{ height: height || 2 }}
                className={cn(
                  'overflow-hidden rounded-md text-[11px] font-semibold leading-6 tabular-nums text-on-accent transition-[height] duration-300 motion-reduce:transition-none',
                  value ? 'bg-ok group-hover:brightness-110' : 'bg-line',
                )}
              >
                {inside && compactMoney(value)}
              </span>
              <span
                className={cn(
                  'pt-2 text-xs',
                  i === now || month === i ? 'font-semibold text-ink' : 'text-ink-muted',
                )}
              >
                {MONTHS[i]!.slice(0, 3)}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Figure({ value, label, className }: { value: string; label: string; className?: string }) {
  return (
    <div className="pt-1">
      <div className={cn('text-[22px] font-semibold leading-tight tabular-nums', className)}>{value}</div>
      <div className="text-xs text-ink-muted">{label}</div>
    </div>
  )
}
