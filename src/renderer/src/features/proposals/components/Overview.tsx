import { useMemo, useState } from 'react'
import { ChevronRight, Copy, Search, Trash2 } from 'lucide-react'
import { STATE_LABEL, proposalState, proposalTotals, type Proposal } from '@shared/proposals'
import { Button } from '@/components/ui/Button'
import { openContextMenu } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/time'
import { approve, createProject, markRejected, markSent, openProject, removeProposal, renew } from '../proposal-flow' // prettier-ignore
import { groupProposals, isUrgent, missingParts, missingText, sumOf, validityText, type GroupId } from '../proposal-view' // prettier-ignore
import { useProposals } from '../proposals-store'
import { dateBr, short } from '../proposals-ui'
import type { ProjectHours } from '../useProjectHours'

const GROUPS: Record<GroupId, { title: string; color: string }> = {
  sent: { title: 'Esperando resposta', color: 'bg-warn' },
  draft: { title: 'Rascunhos', color: 'bg-ink-faint' },
  approved: { title: 'Aprovadas', color: 'bg-ok' },
  closed: { title: 'Encerradas', color: 'bg-line' },
}
/** A partir de quantas propostas a busca aparece. */
const SEARCH_FROM = 7

/** A entrada das Propostas: quanto há em cada situação e o próximo passo de cada uma. */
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
  const [closed, setClosed] = useState(false)
  const year = today.slice(0, 4)
  const q = query.trim().toLowerCase()
  const showClosed = closed || !!q
  const groups = useMemo(
    () =>
      groupProposals(
        q
          ? proposals.filter((p) => `${p.title} ${p.client} ${p.number}`.toLowerCase().includes(q))
          : proposals,
        today,
      ),
    [proposals, q, today],
  )
  const figures = useMemo(() => {
    const all = groupProposals(proposals, today)
    const of = (id: GroupId): Proposal[] => all.find((g) => g.id === id)?.proposals ?? []
    return [
      { id: 'sent' as const, label: 'esperando resposta', value: sumOf(of('sent')) },
      { id: 'draft' as const, label: 'em rascunho', value: sumOf(of('draft')) },
      {
        id: 'approved' as const,
        label: `aprovado em ${year}`,
        value: sumOf(of('approved').filter((p) => p.issuedAt.startsWith(year))),
      },
    ]
  }, [proposals, today, year])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-8 px-10 py-8">
        <section aria-label="Resumo" className="flex gap-1">
          {figures.map((f) => (
            <div key={f.id} style={{ flex: `${Math.max(f.value, 1)} 1 0` }} className="min-w-[190px]">
              <div aria-hidden="true" className={cn('h-2.5 rounded-[3px]', GROUPS[f.id].color)} />
              <div className="pt-3 text-2xl font-semibold leading-tight tabular-nums">{short(f.value)}</div>
              <div className="text-[13px] text-ink-muted">{f.label}</div>
            </div>
          ))}
        </section>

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

        {groups.map((g) =>
          g.id === 'closed' ? (
            <section key={g.id} aria-label="Encerradas">
              <button
                type="button"
                aria-expanded={showClosed}
                onClick={() => setClosed(!closed)}
                className="flex h-10 w-full items-center gap-2 border-t border-line text-left text-[13px] text-ink-muted hover:text-ink"
              >
                <ChevronRight size={13} className={cn('transition-transform', showClosed && 'rotate-90')} />
                {g.proposals.length} {g.proposals.length === 1 ? 'encerrada' : 'encerradas'}: recusadas ou
                vencidas
              </button>
              {showClosed && <Rows proposals={g.proposals} today={today} hours={hours} />}
            </section>
          ) : (
            <section key={g.id} aria-label={GROUPS[g.id].title}>
              <h2 className="flex items-baseline gap-2 pb-2 text-[15px] font-semibold">
                <span
                  aria-hidden="true"
                  className={cn('h-2 w-2 self-center rounded-full', GROUPS[g.id].color)}
                />
                {GROUPS[g.id].title}
                <span className="text-xs font-normal text-ink-muted">{g.proposals.length}</span>
              </h2>
              <Rows proposals={g.proposals} today={today} hours={hours} />
            </section>
          ),
        )}
        {groups.length === 0 && <p className="text-ink-muted">Nenhuma proposta com essa busca.</p>}
      </div>
    </div>
  )
}

function Rows(props: { proposals: Proposal[]; today: string; hours: Record<string, ProjectHours> }) {
  return (
    <ul>
      {props.proposals.map((p) => (
        <Row
          key={p.id}
          proposal={p}
          today={props.today}
          hours={p.hoursProjectId ? props.hours[p.hoursProjectId] : undefined}
        />
      ))}
    </ul>
  )
}

function Row({ proposal: p, today, hours }: { proposal: Proposal; today: string; hours?: ProjectHours }) {
  const open = () => useProposals.getState().select(p.id)
  const state = proposalState(p, today)
  return (
    <li
      onContextMenu={(e) =>
        openContextMenu(e, [
          {
            label: 'Duplicar como nova',
            icon: <Copy size={14} />,
            onSelect: () => useProposals.getState().duplicate(p.id),
          },
          'separator',
          {
            label: 'Excluir',
            icon: <Trash2 size={14} />,
            danger: true,
            onSelect: () => void removeProposal(p),
          },
        ])
      }
      className="grid min-h-[66px] grid-cols-[minmax(0,1fr)_200px_116px_196px] items-center gap-5 border-t border-line py-2 text-[13px]"
    >
      <button type="button" onClick={open} className="group min-w-0 text-left">
        <span className="block truncate text-[15px] font-semibold group-hover:underline">
          {p.title || 'Sem título'}
        </span>
        <span className="block truncate text-xs text-ink-muted">
          {[p.client, `nº ${p.number}`].filter(Boolean).join(', ')}
        </span>
      </button>
      <div className="min-w-0">
        <Progress proposal={p} today={today} hours={hours} />
        <div className="text-xs text-ink-muted">
          {state === 'draft'
            ? `Mudada ${relativeTime(Date.parse(p.updatedAt))}`
            : `Emitida em ${dateBr(p.issuedAt)}`}
        </div>
      </div>
      <span className="text-right text-[15px] font-semibold tabular-nums">
        {short(proposalTotals(p).total)}
      </span>
      <div className="flex justify-end gap-1.5">
        {state === 'draft' &&
          (missingParts(p).length ? (
            <Button onClick={open}>Continuar</Button>
          ) : (
            <Button onClick={() => markSent(p)}>Marcar enviada</Button>
          ))}
        {state === 'sent' && (
          <>
            <Button variant="ghost" onClick={() => markRejected(p)}>
              Recusou
            </Button>
            <Button onClick={() => void approve(p)}>Aprovou</Button>
          </>
        )}
        {state === 'approved' &&
          (p.hoursProjectId ? (
            <Button onClick={() => void openProject(p)}>Abrir nas Horas</Button>
          ) : (
            <Button onClick={() => void createProject(p)}>Criar projeto nas Horas</Button>
          ))}
        {state === 'expired' && <Button onClick={() => renew(p, today)}>Renovar por 30 dias</Button>}
      </div>
    </li>
  )
}

function Progress({
  proposal: p,
  today,
  hours,
}: {
  proposal: Proposal
  today: string
  hours?: ProjectHours
}) {
  const state = proposalState(p, today)
  if (state === 'approved' && hours && hours.budget > 0) {
    const ratio = hours.spent / hours.budget
    const text = `${String(hours.spent).replace('.', ',')} de ${String(hours.budget).replace('.', ',')} h`
    return (
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="h-[5px] flex-1 overflow-hidden rounded-full bg-surface-3">
          <span
            className={cn('block h-full rounded-full', ratio > 1 ? 'bg-danger' : 'bg-ok')}
            style={{ width: `${Math.min(100, ratio * 100)}%` }}
          />
        </span>
        <span className="flex-none text-xs text-ink-muted">{text}</span>
      </div>
    )
  }
  const text =
    state === 'draft'
      ? missingText(missingParts(p))
      : state === 'sent' || state === 'expired'
        ? validityText(p.validUntil, today)
        : state === 'approved'
          ? p.hoursProjectId
            ? 'Em andamento nas Horas'
            : 'Falta o projeto nas Horas'
          : STATE_LABEL[state]
  return <div className={cn('font-medium', isUrgent(p, today) && 'text-warn')}>{text}</div>
}
