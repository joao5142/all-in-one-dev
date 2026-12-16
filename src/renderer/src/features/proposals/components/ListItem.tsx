import { Copy, Trash2 } from 'lucide-react'
import { STATE_LABEL, proposalState, proposalTotals, type Proposal } from '@shared/proposals'
import { openContextMenu } from '@/components/ui/context-menu'
import { confirm } from '@/components/ui/dialogs'
import { cn } from '@/lib/cn'
import { useProposals } from '../proposals-store'
import { DOT, short } from '../proposals-ui'

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface-1 px-2.5 py-2">
      <div className="truncate text-[11px] text-ink-faint">{label}</div>
      <div className="truncate font-mono text-sm font-semibold">{value}</div>
    </div>
  )
}

export function ListItem({
  proposal: p,
  active,
  today,
}: {
  proposal: Proposal
  active: boolean
  today: string
}) {
  const state = proposalState(p, today)
  return (
    <button
      type="button"
      aria-current={active ? 'true' : undefined}
      onClick={() => useProposals.getState().select(p.id)}
      onContextMenu={(e) =>
        openContextMenu(e, [
          {
            label: 'Duplicar como nova',
            icon: <Copy size={14} />,
            onSelect: () => useProposals.getState().duplicate(p.id),
          },
          {
            label: 'Excluir',
            icon: <Trash2 size={14} />,
            danger: true,
            onSelect: () => void removeProposal(p),
          },
        ])
      }
      className={cn(
        'flex flex-col gap-0.5 rounded-lg border px-2.5 py-2 text-left',
        active ? 'border-hue/35 bg-hue/10' : 'border-transparent hover:bg-surface-2/60',
      )}
    >
      <span className="flex items-baseline gap-2">
        <span className={cn('min-w-0 flex-1 truncate', active ? 'font-semibold' : 'font-medium')}>
          {p.title || 'Sem título'}
        </span>
        <span className="flex-none font-mono text-xs">{short(proposalTotals(p).total)}</span>
      </span>
      <span className="flex items-center gap-2 text-xs text-ink-faint">
        <span className="flex flex-none items-center gap-1.5 text-ink-muted">
          <span className={cn('h-[7px] w-[7px] rounded-full', DOT[state])} />
          {STATE_LABEL[state]}
        </span>
        <span className="min-w-0 flex-1 truncate">{p.client}</span>
        <span className="flex-none font-mono">{p.number}</span>
      </span>
    </button>
  )
}

async function removeProposal(p: Proposal): Promise<void> {
  const ok = await confirm({
    title: `Excluir a proposta "${p.title || p.number}"?`,
    message: 'Ela sai da lista. O PDF já gerado e o projeto nas Horas (se houver) continuam onde estão.',
    confirmLabel: 'Excluir',
    danger: true,
  })
  if (ok) useProposals.getState().remove(p.id)
}
