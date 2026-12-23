import { Check, Copy, Mail, MoreHorizontal, Trash2, X } from 'lucide-react'
import { STATE_LABEL, proposalState, proposalTotals, type Proposal } from '@shared/proposals'
import { Button, IconButton } from '@/components/ui/Button'
import { openContextMenu, useContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { initials } from '@/lib/initials'
import { tagTone } from '@/lib/tag-tone'
import { approve, createProject, markRejected, markSent, openProject, remind, removeProposal, renew } from '../proposal-flow' // prettier-ignore
import { isUrgent, missingParts, missingText, validityText } from '../proposal-view'
import { useProposals } from '../proposals-store'
import { dateBr, short } from '../proposals-ui'
import type { ProjectHours } from '../useProjectHours'

const comma = (n: number): string => String(n).replace('.', ',')

/** Uma proposta na lista: de quem é, quanto vale, em que pé está e o próximo passo. */
export function ProposalCard({
  proposal: p,
  today,
  hours,
}: {
  proposal: Proposal
  today: string
  hours?: ProjectHours
}) {
  const state = proposalState(p, today)
  const open = () => useProposals.getState().select(p.id)
  const name = p.title || 'Sem título'
  const late = isUrgent(p, today)
  const menu: MenuEntry[] = [
    ...(state === 'sent' || state === 'expired'
      ? [
          { label: 'Cobrar por e-mail', icon: <Mail size={14} />, onSelect: () => remind(p) },
          ...(state === 'expired'
            ? [{ label: 'Aprovou', icon: <Check size={14} />, onSelect: () => void approve(p) }]
            : []),
          { label: 'Recusou', icon: <X size={14} />, onSelect: () => markRejected(p) },
          'separator' as const,
        ]
      : []),
    {
      label: 'Duplicar como nova',
      icon: <Copy size={14} />,
      onSelect: () => useProposals.getState().duplicate(p.id),
    },
    'separator',
    { label: 'Excluir', icon: <Trash2 size={14} />, danger: true, onSelect: () => void removeProposal(p) },
  ]
  const note = {
    draft: missingText(missingParts(p)),
    sent: validityText(p.validUntil, today),
    expired: validityText(p.validUntil, today),
    approved: `Aprovada em ${dateBr(p.approvedAt)}`,
    rejected: STATE_LABEL.rejected,
  }[state]

  return (
    <li
      onContextMenu={(e) => openContextMenu(e, menu)}
      className="flex gap-3.5 rounded-[14px] border border-line bg-surface-1 py-3 pl-4 pr-3 text-[13px] transition-colors hover:border-ink-faint"
    >
      <span
        aria-hidden="true"
        className={cn(
          'mt-0.5 flex h-10 w-10 flex-none items-center justify-center rounded-full text-[15px] font-semibold',
          p.client.trim() ? `tag-tone-${tagTone(p.client)}` : 'bg-surface-2 text-ink-muted',
        )}
      >
        {initials(p.client)}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1">
          <button type="button" onClick={open} className="group min-w-0 flex-1 text-left">
            <span className="block truncate font-semibold group-hover:underline" title={name}>
              {name}
            </span>
            <span className="block truncate text-xs text-ink-muted">
              {[p.client, short(proposalTotals(p).total)].filter(Boolean).join(', ')}
            </span>
          </button>
          <IconButton
            label={`Mais ações: ${name}`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              useContextMenu.getState().show(r.right - 200, r.bottom + 4, menu)
            }}
          >
            <MoreHorizontal size={15} />
          </IconButton>
        </div>
        <div className="flex min-h-7 items-center gap-2 pr-1">
          {state === 'approved' && p.hoursProjectId ? (
            <HoursBar hours={hours} onOpen={() => void openProject(p)} />
          ) : (
            <>
              <span
                className={cn('min-w-0 flex-1 text-xs', late ? 'font-semibold text-warn' : 'text-ink-muted')}
              >
                {note}
              </span>
              {state === 'draft' &&
                (missingParts(p).length ? (
                  <Button size="sm" onClick={open}>
                    Continuar
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => markSent(p)}>
                    Marcar enviada
                  </Button>
                ))}
              {state === 'sent' && (
                <Button size="sm" onClick={() => void approve(p)}>
                  Aprovou
                </Button>
              )}
              {state === 'approved' && (
                <Button size="sm" title="Criar projeto nas Horas" onClick={() => void createProject(p)}>
                  Criar projeto
                </Button>
              )}
              {state === 'expired' && (
                <Button size="sm" onClick={() => renew(p, today)}>
                  Renovar por 30 dias
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </li>
  )
}

function HoursBar({ hours, onOpen }: { hours?: ProjectHours; onOpen: () => void }) {
  const known = !!hours && hours.budget > 0
  const ratio = known ? hours.spent / hours.budget : 0
  return (
    <button
      type="button"
      onClick={onOpen}
      title="Abrir nas Horas"
      className="group flex h-7 min-w-0 flex-1 items-center gap-2.5 text-left text-xs text-ink-muted hover:text-ink"
    >
      {known && (
        <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3">
          <span
            className={cn('block h-full rounded-full', ratio > 1 ? 'bg-danger' : 'bg-ok')}
            style={{ width: `${Math.min(100, ratio * 100)}%` }}
          />
        </span>
      )}
      <span className="flex-none group-hover:underline">
        {known ? `${comma(hours.spent)} de ${comma(hours.budget)} h` : 'Em andamento nas Horas'}
      </span>
    </button>
  )
}
