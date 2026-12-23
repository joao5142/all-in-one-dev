import { Plus } from 'lucide-react'
import type { Proposal } from '@shared/proposals'
import { cn } from '@/lib/cn'
import { approve, createProject, markRejected, markSent, remind } from '../proposal-flow'
import { nextStep, type NextKind } from '../proposal-view'
import { useProposals } from '../proposals-store'
import { MiniSheet } from './MiniSheet'

interface Action {
  label: string
  run: () => void
}

const STRONG = 'h-9 min-w-0 flex-1 truncate rounded-lg bg-ink px-3 font-semibold text-bg hover:opacity-90'
const LIGHT = 'h-9 flex-none rounded-lg bg-surface-1 px-3.5 font-semibold hover:bg-surface-2'

function actionsOf(kind: NextKind, p: Proposal): Action[] {
  const open = { label: 'Abrir', run: () => useProposals.getState().select(p.id) }
  switch (kind) {
    case 'urgent':
    case 'waiting':
      return [
        { label: 'Cobrar por e-mail', run: () => remind(p) },
        { label: 'Aprovou', run: () => void approve(p) },
        { label: 'Recusou', run: () => markRejected(p) },
      ]
    case 'ready':
      return [{ label: 'Marcar enviada', run: () => markSent(p) }, open]
    case 'incomplete':
      return [{ ...open, label: 'Continuar' }]
    case 'project':
      return [{ label: 'Criar projeto nas Horas', run: () => void createProject(p) }, open]
  }
}

/** A proposta que pede alguma coisa agora, com a folha dela e o que dá para fazer. */
export function NextCard({ proposals, today }: { proposals: Proposal[]; today: string }) {
  const next = nextStep(proposals, today)
  const urgent = next?.kind === 'urgent'
  return (
    <section
      aria-label={urgent ? 'Precisa de você' : 'Próximo passo'}
      className={cn(
        'flex min-h-[380px] flex-col overflow-hidden rounded-2xl px-6 py-[22px] text-[13px]',
        urgent ? 'bg-warn/12 [[data-theme=papel]_&]:bg-warn/20' : 'bg-hue/12',
      )}
    >
      {next ? (
        <>
          <p className="flex items-center gap-2 text-xs font-semibold">
            <span aria-hidden="true" className={cn('h-2 w-2 rounded-full', urgent ? 'bg-warn' : 'bg-hue')} />
            {urgent ? 'Precisa de você' : 'Próximo passo'}
          </p>
          <h2 className="pt-0.5 text-[22px] font-semibold leading-tight [overflow-wrap:anywhere]">
            {next.text}
          </h2>
          <div className="flex flex-1 items-center justify-center py-5">
            <MiniSheet
              proposal={next.proposal}
              onOpen={() => useProposals.getState().select(next.proposal.id)}
            />
          </div>
          <div className="flex gap-2">
            {actionsOf(next.kind, next.proposal).map((a, i) => (
              <button key={a.label} type="button" onClick={a.run} className={i ? LIGHT : STRONG}>
                {a.label}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-start justify-center gap-4">
          <div>
            <h2 className="text-[22px] font-semibold leading-tight">Nenhuma proposta em aberto</h2>
            <p className="pt-1 text-ink-muted">Todas as enviadas já tiveram resposta.</p>
          </div>
          <button
            type="button"
            onClick={() => useProposals.getState().create()}
            className="flex h-9 items-center gap-2 rounded-lg bg-ink px-3.5 font-semibold text-bg hover:opacity-90"
          >
            <Plus size={14} />
            Começar uma proposta
          </button>
        </div>
      )}
    </section>
  )
}
