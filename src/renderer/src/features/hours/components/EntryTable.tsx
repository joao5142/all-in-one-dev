import { forwardRef, useEffect, useRef, useState, type ReactNode } from 'react'
import { Plus } from 'lucide-react'
import {
  daysInMonth,
  entryAmount,
  AUTHOR_LABEL,
  entryDateLabel,
  formatDuration,
  formatMoney,
  KIND_LABEL,
  monthOf,
  tracksHours,
  type EntryKind,
  type HoursEntry,
  type HoursProject,
  type MonthSummary,
} from '@shared/hours'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { localDay } from '@/lib/time'
import { useHours } from '../hours-store'
import { readDuration } from '../hours-ui'
import { FIELD } from './CommitInput'

interface EntryTableProps {
  project: HoursProject
  month: string
  entries: HoursEntry[]
  summary: MonthSummary
}

/** Tabela do mês. As colunas de horas e valor dependem da cobrança do projeto. */
export const EntryTable = forwardRef<HTMLInputElement, EntryTableProps>(function EntryTable(
  { project, month, entries, summary },
  quickAddRef,
) {
  const selectedId = useHours((s) => s.selectedId)
  const select = useHours((s) => s.select)
  const hours = tracksHours(project)
  const money = project.billing === 'hourly'

  return (
    <div className="flex flex-col gap-3">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-0">
          <thead>
            <tr className="text-left text-xs text-ink-faint">
              <Th className="w-[15%]">Data</Th>
              <Th>O que foi feito</Th>
              {hours && <Th className="w-[9%] text-right">{money ? 'Horas' : 'Horas (só você)'}</Th>}
              {money && <Th className="w-[13%] text-right">Valor</Th>}
              <Th className="w-[12%]">Descrição</Th>
              <Th className="w-[13%]">Quem lançou</Th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => {
              const active = entry.id === selectedId
              const amount = entryAmount(project, entry)
              return (
                <tr
                  key={entry.id}
                  onClick={() => select(entry.id)}
                  className={cn(
                    'cursor-pointer align-top',
                    active ? 'bg-accent/10' : 'hover:bg-surface-2/50',
                  )}
                >
                  <th
                    scope="row"
                    className={cn(TD, 'whitespace-nowrap text-left font-mono text-xs font-normal')}
                  >
                    {entryDateLabel(entry)}
                  </th>
                  <td className={TD}>
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => select(entry.id)}
                      className={cn('block w-full text-left', active && 'font-semibold')}
                    >
                      {entry.kind === 'work' ? (
                        entry.title
                      ) : (
                        <span className="inline-flex h-5 items-center rounded-full border border-line px-2 text-xs text-ink-muted">
                          {entry.title}
                        </span>
                      )}
                    </button>
                  </td>
                  {hours && (
                    <td className={cn(TD, 'text-right font-mono text-xs')}>
                      {entry.kind === 'work' ? formatDuration(entry.minutes) || '–' : '–'}
                    </td>
                  )}
                  {money && (
                    <td className={cn(TD, 'whitespace-nowrap text-right font-mono text-xs')}>
                      {amount !== null ? formatMoney(amount) : '–'}
                    </td>
                  )}
                  <td className={cn(TD, 'whitespace-nowrap text-xs')}>
                    {entry.details ? (
                      <span className="text-accent">com detalhes</span>
                    ) : (
                      <span className="text-ink-faint">–</span>
                    )}
                  </td>
                  <td className={cn(TD, 'text-xs')}>
                    <span className={entry.origin === 'user' ? 'text-ink-muted' : 'text-ok'}>
                      {AUTHOR_LABEL[entry.origin]}
                    </span>
                    {entry.lastEditor !== entry.origin && (
                      <span className="block text-ink-faint">
                        editado por {AUTHOR_LABEL[entry.lastEditor].toLowerCase()}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
            {entries.length === 0 && (
              <tr>
                <th scope="row" className={cn(TD, 'text-left font-normal text-ink-faint')}>
                  –
                </th>
                <td className={cn(TD, 'text-ink-muted')}>Nada lançado neste mês ainda.</td>
                {hours && <td className={TD} />}
                {money && <td className={TD} />}
                <td className={TD} />
                <td className={TD} />
              </tr>
            )}
          </tbody>
          {hours && entries.length > 0 && (
            <tfoot>
              <tr className="font-semibold">
                <th scope="row" className="px-3 py-2.5 text-left">
                  Total
                </th>
                <td />
                <td className="px-3 py-2.5 text-right font-mono text-xs">
                  {formatDuration(summary.minutes)}
                </td>
                {money && (
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs text-accent">
                    {formatMoney(summary.amount ?? 0)}
                  </td>
                )}
                <td />
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <QuickAdd ref={quickAddRef} month={month} entries={entries} withHours={hours} />
    </div>
  )
})

const TD = 'border-b border-line px-3 py-2.5'

function Th({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn('whitespace-nowrap border-b border-line px-3 py-2.5 font-semibold', className)}
    >
      {children}
    </th>
  )
}

/** Dia sugerido para o próximo lançamento: hoje, ou o dia seguinte ao último lançado. */
function suggestDate(month: string, entries: HoursEntry[]): string {
  const today = localDay()
  if (monthOf(today) === month) return today
  const last = entries.at(-1)
  if (!last) return `${month}-01`
  const next = Math.min(Number((last.endDate ?? last.date).slice(8, 10)) + 1, daysInMonth(month))
  return `${month}-${String(next).padStart(2, '0')}`
}

interface QuickAddProps {
  month: string
  entries: HoursEntry[]
  withHours: boolean
}

/** Linha de inserção rápida: escreve, aperta Enter e o lançamento entra na tabela. */
const QuickAdd = forwardRef<HTMLInputElement, QuickAddProps>(function QuickAdd(
  { month, entries, withHours },
  titleRef,
) {
  const addEntry = useHours((s) => s.addEntry)
  const select = useHours((s) => s.select)
  const draftDate = useHours((s) => s.draftDate)
  const focusNonce = useHours((s) => s.quickAddNonce)
  const [date, setDate] = useState(() => suggestDate(month, entries))
  const [title, setTitle] = useState('')
  const [time, setTime] = useState('')
  const [kind, setKind] = useState<EntryKind>('work')

  // Ao trocar de mês (ou de projeto) a data sugerida acompanha.
  useEffect(() => {
    setDate(draftDate ?? suggestDate(month, entries))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao trocar o mês ou a data vinda do calendário
  }, [month, draftDate])

  // "Lançar hoje" (Início) e "Novo lançamento" pedem foco aqui. O pedido pode chegar
  // com a tela ainda escondida: guarda e atende quando as Horas aparecerem.
  const visible = useNav((s) => s.tool === 'hours')
  const handled = useRef(0)
  useEffect(() => {
    if (!visible || focusNonce === handled.current || !titleRef || typeof titleRef === 'function') return
    handled.current = focusNonce
    requestAnimationFrame(() => titleRef.current?.focus())
  }, [focusNonce, titleRef, visible])

  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-line p-1.5 focus-within:border-ink-faint"
      onSubmit={async (e) => {
        e.preventDefault()
        const minutes = withHours && kind === 'work' ? readDuration(time) : null
        if (minutes === undefined) return
        const entry = await addEntry({ date, title, kind, minutes })
        if (!entry) return
        setTitle('')
        setTime('')
        // Férias e folgas costumam ser períodos: abre o detalhe para informar o último dia.
        if (kind !== 'work') select(entry.id)
        setKind('work')
      }}
    >
      <input
        type="date"
        aria-label="Data"
        value={date}
        onChange={(e) => setDate(e.target.value)}
        className={cn(FIELD, 'w-[140px] flex-none')}
      />
      <select
        aria-label="Tipo"
        value={kind}
        onChange={(e) => setKind(e.target.value as EntryKind)}
        className={cn(FIELD, 'w-[110px] flex-none')}
      >
        {(Object.keys(KIND_LABEL) as EntryKind[]).map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <input
        ref={titleRef}
        aria-label="O que foi feito"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder={kind === 'work' ? 'Escreva o que foi feito e aperte Enter…' : 'Observação (opcional)'}
        className={cn(FIELD, 'flex-1 basis-[220px]')}
      />
      {withHours && kind === 'work' && (
        <input
          aria-label="Horas"
          value={time}
          onChange={(e) => setTime(e.target.value)}
          placeholder="8:00"
          className={cn(FIELD, 'w-[76px] flex-none text-right font-mono')}
        />
      )}
      <Button type="submit" icon={<Plus size={14} />}>
        Adicionar
      </Button>
    </form>
  )
})
