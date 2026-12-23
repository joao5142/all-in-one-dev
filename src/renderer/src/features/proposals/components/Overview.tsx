import { useMemo, useState, type ReactNode } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import type { Proposal } from '@shared/proposals'
import { cn } from '@/lib/cn'
import { approvalYears, groupProposals, sumOf, yearFigures, type GroupId } from '../proposal-view'
import { MONTHS, short } from '../proposals-ui'
import type { ProjectHours } from '../useProjectHours'
import { NextCard } from './NextCard'
import { ProposalCard } from './ProposalCard'
import { YearCard } from './YearCard'

/** A partir de quantas propostas a busca aparece. */
const SEARCH_FROM = 7
/** Quantas cada coluna mostra antes do "Mostrar mais". */
const COLUMN_LIMIT = 5

/** A entrada das Propostas: o ano, a que pede resposta e o próximo passo de cada uma. */
export function Overview({
  proposals,
  today,
  hours,
}: {
  proposals: Proposal[]
  today: string
  hours: Record<string, ProjectHours>
}) {
  const [query, setQuery] = useState('')
  const [closedOpen, setClosedOpen] = useState(false)
  const [chosenYear, setYear] = useState<string | null>(null)
  const [chosenMonth, setMonth] = useState<number | null>(null)
  const years = useMemo(() => approvalYears(proposals, today), [proposals, today])
  const year = chosenYear && years.includes(chosenYear) ? chosenYear : today.slice(0, 4)
  const figures = useMemo(() => yearFigures(proposals, year, today), [proposals, year, today])
  // O mês escolhido pode ficar vazio (uma proposta excluída, por exemplo).
  const month = chosenMonth !== null && figures.months[chosenMonth] ? chosenMonth : null
  const q = query.trim().toLowerCase()
  const groups = useMemo(() => {
    const found = q
      ? proposals.filter((p) => `${p.title} ${p.client} ${p.number}`.toLowerCase().includes(q))
      : proposals
    const all = groupProposals(found, today)
    return (id: GroupId): Proposal[] => all.find((g) => g.id === id)?.proposals ?? []
  }, [proposals, q, today])
  const closed = groups('closed')
  // A busca olha todos os anos; sem ela, a coluna acompanha o gráfico.
  const approved = q
    ? groups('approved')
    : figures.approved.filter((p) => month === null || Number(p.approvedAt.slice(5, 7)) - 1 === month)
  const column = { today, hours, searching: !!q }

  return (
    <div className="@container min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-6 px-8 py-6">
        <div className="grid gap-5 @[940px]:grid-cols-[minmax(0,1fr)_372px]">
          <YearCard
            figures={figures}
            year={year}
            years={years}
            month={month}
            today={today}
            onYear={(y) => {
              setYear(y)
              setMonth(null)
            }}
            onMonth={setMonth}
          />
          <NextCard proposals={proposals} today={today} />
        </div>

        {proposals.length >= SEARCH_FROM && (
          <label className="flex h-[34px] w-full max-w-[360px] items-center gap-2 rounded-lg border border-line bg-surface-1 px-2.5 focus-within:border-ink-faint">
            <Search size={14} className="flex-none text-ink-muted" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar propostas"
              placeholder="Buscar por título, cliente ou número"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-hidden placeholder:text-ink-muted"
            />
          </label>
        )}

        <div className="grid items-start gap-x-5 gap-y-7 @[620px]:grid-cols-2 @[940px]:grid-cols-3">
          <Column
            title="Rascunhos"
            color="bg-ink-faint"
            proposals={groups('draft')}
            empty="Nenhum rascunho."
            {...column}
          />
          <Column
            title="Esperando resposta"
            color="bg-warn"
            proposals={groups('sent')}
            empty="Nenhuma esperando resposta."
            {...column}
          />
          <Column
            key={`${year}-${month}`}
            title={q ? 'Aprovadas' : `Aprovadas em ${month === null ? year : MONTHS[month]}`}
            color="bg-ok"
            proposals={approved}
            empty={`Nenhuma aprovada em ${year} ainda.`}
            {...column}
          >
            {!q && approved.length === 0 && years[years.indexOf(year) + 1] && (
              <button
                type="button"
                onClick={() => setYear(years[years.indexOf(year) + 1]!)}
                className="text-[13px] font-medium underline"
              >
                Ver as de {years[years.indexOf(year) + 1]}
              </button>
            )}
          </Column>
        </div>

        {closed.length > 0 && (
          <section aria-label="Encerradas">
            <button
              type="button"
              aria-expanded={closedOpen || !!q}
              onClick={() => setClosedOpen(!closedOpen)}
              className="flex h-10 w-full items-center gap-2 border-t border-line text-left text-[13px] text-ink-muted hover:text-ink"
            >
              <ChevronRight
                size={13}
                className={cn('transition-transform', (closedOpen || q) && 'rotate-90')}
              />
              {closed.length} {closed.length === 1 ? 'encerrada' : 'encerradas'}: recusadas ou vencidas
            </button>
            {(closedOpen || q) && (
              <ul className="grid gap-x-5 gap-y-2.5 pt-1 @[620px]:grid-cols-2 @[940px]:grid-cols-3">
                {closed.map((p) => (
                  <ProposalCard key={p.id} proposal={p} today={today} />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  )
}

function Column({
  title,
  color,
  proposals,
  empty,
  today,
  hours,
  searching,
  children,
}: {
  title: string
  color: string
  proposals: Proposal[]
  empty: string
  today: string
  hours: Record<string, ProjectHours>
  searching: boolean
  children?: ReactNode
}) {
  const [all, setAll] = useState(false)
  const rest = proposals.length - COLUMN_LIMIT
  // Esconder uma só não compensa o clique.
  const cut = !all && !searching && rest > 1
  return (
    <section aria-label={title} className="min-w-0">
      <h2 className="flex items-baseline gap-2 pb-2.5 text-[15px] font-semibold">
        <span aria-hidden="true" className={cn('h-2 w-2 flex-none self-center rounded-full', color)} />
        {title}
        <span className="flex-1 text-xs font-normal text-ink-muted">{proposals.length || ''}</span>
        {proposals.length > 0 && <span className="text-[13px] tabular-nums">{short(sumOf(proposals))}</span>}
      </h2>
      {proposals.length > 0 ? (
        <ul className="flex flex-col gap-2.5">
          {(cut ? proposals.slice(0, COLUMN_LIMIT) : proposals).map((p) => (
            <ProposalCard
              key={p.id}
              proposal={p}
              today={today}
              hours={p.hoursProjectId ? hours[p.hoursProjectId] : undefined}
            />
          ))}
        </ul>
      ) : (
        <p className="text-[13px] text-ink-muted">{searching ? 'Nada com essa busca.' : empty}</p>
      )}
      {cut && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="flex h-9 items-center text-[13px] text-ink-muted hover:text-ink"
        >
          Mostrar mais {rest}
        </button>
      )}
      {children}
    </section>
  )
}
