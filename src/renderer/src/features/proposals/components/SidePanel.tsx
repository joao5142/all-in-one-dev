import type { ReactNode } from 'react'
import { FolderOpen } from 'lucide-react'
import { formatMoney } from '@shared/hours'
import { BILLING_LABEL, proposalState, proposalTotals, type Proposal, type ProposalBilling } from '@shared/proposals' // prettier-ignore
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { INPUT, MoneyInput, NumberInput } from '../fields'
import { approve, backToDraft, createProject, markRejected, markSent, openProject, renew } from '../proposal-flow' // prettier-ignore
import { isUrgent, missingParts, missingText, validityText } from '../proposal-view'
import { useProposals } from '../proposals-store'
import { DOT } from '../proposals-ui'

const TITLE = {
  draft: 'Rascunho',
  sent: 'Esperando resposta',
  approved: 'Aprovada',
  rejected: 'Recusada',
  expired: 'Vencida sem resposta',
}

/** Ao lado da folha: em que pé está, o próximo passo e o que não é texto dela. */
export function SidePanel({
  proposal: p,
  dirty,
  today,
}: {
  proposal: Proposal
  dirty: boolean
  today: string
}) {
  const state = proposalState(p, today)
  const totals = proposalTotals(p)
  const set = <K extends keyof Proposal>(key: K, value: Proposal[K]) =>
    useProposals.getState().patch(p.id, { [key]: value })
  const locked = p.status === 'approved'
  const paidSteps = p.billing !== 'fixed' ? p.steps.length : 0
  const note = {
    draft: missingText(missingParts(p)),
    sent: validityText(p.validUntil, today),
    expired: validityText(p.validUntil, today),
    approved: 'A folha fica travada como foi aceita. Para mudar o escopo, duplique como nova.',
    rejected: 'Dá para reabrir, ajustar e mandar de novo.',
  }[state]

  return (
    <aside
      aria-label="Ajustes da proposta"
      className="flex w-[300px] flex-none flex-col gap-7 overflow-y-auto border-l border-line px-5 py-6 text-[13px]"
    >
      <section>
        <h2 className="flex items-center gap-2 text-[15px] font-semibold">
          <span aria-hidden="true" className={cn('h-[9px] w-[9px] rounded-full', DOT[state])} />
          {TITLE[state]}
        </h2>
        <p className={cn('pb-3.5 pt-1', isUrgent(p, today) ? 'text-warn' : 'text-ink-muted')}>{note}</p>
        {state === 'approved' && (
          <div className="pb-3.5">
            <Line label="Aprovada em">
              <input
                type="date"
                value={p.approvedAt}
                max={today}
                onChange={(e) => e.target.value && set('approvedAt', e.target.value)}
                className={INPUT}
              />
            </Line>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {state === 'draft' && (
            <Button variant="outline" className="flex-1" onClick={() => markSent(p)}>
              Marcar enviada
            </Button>
          )}
          {(state === 'sent' || state === 'expired') && (
            <>
              <Button variant="outline" className="flex-1" onClick={() => void approve(p)}>
                Aprovou
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => markRejected(p)}>
                Recusou
              </Button>
            </>
          )}
          {state === 'expired' && (
            <Button variant="outline" className="w-full" onClick={() => renew(p, today)}>
              Renovar por 30 dias
            </Button>
          )}
          {state === 'approved' &&
            (p.hoursProjectId ? (
              <Button variant="outline" className="flex-1" onClick={() => void openProject(p)}>
                Abrir nas Horas
              </Button>
            ) : (
              <Button variant="outline" className="flex-1" onClick={() => void createProject(p)}>
                Criar projeto nas Horas
              </Button>
            ))}
          {p.approvedPdf && (
            <Button
              variant="ghost"
              className="w-full"
              icon={<FolderOpen size={14} />}
              onClick={() => void api.proposals.reveal(p.approvedPdf!)}
            >
              Mostrar o PDF aprovado
            </Button>
          )}
          {(state === 'sent' || state === 'expired' || state === 'rejected') && (
            <Button variant="ghost" className="w-full" onClick={() => backToDraft(p)}>
              {state === 'rejected' ? 'Reabrir como rascunho' : 'Voltar a rascunho'}
            </Button>
          )}
        </div>
      </section>

      <fieldset disabled={locked}>
        <h3 className="pb-2.5 text-xs font-semibold text-ink-muted">Como cobrar</h3>
        <div
          role="radiogroup"
          aria-label="Como cobrar"
          className="mb-3 flex gap-0.5 rounded-lg bg-surface-2 p-0.5"
        >
          {(Object.keys(BILLING_LABEL) as ProposalBilling[]).map((b) => (
            <button
              key={b}
              type="button"
              role="radio"
              aria-checked={p.billing === b}
              onClick={() => set('billing', b)}
              className={cn(
                'h-7 flex-1 rounded-md text-xs font-medium',
                p.billing === b ? 'bg-surface-1 text-ink shadow-xs' : 'text-ink-muted enabled:hover:text-ink',
              )}
            >
              {BILLING_LABEL[b]}
            </button>
          ))}
        </div>
        {p.billing === 'hourly' && (
          <Line label="Valor por hora">
            <MoneyInput value={p.hourlyRate || null} onChange={(v) => set('hourlyRate', v ?? 0)} />
          </Line>
        )}
        {p.billing === 'fixed' && (
          <Line label="Valor total">
            <MoneyInput value={p.fixedAmount} onChange={(v) => set('fixedAmount', v)} />
          </Line>
        )}
        <Line label="Entrada (%)">
          <NumberInput
            value={p.entryPercent || null}
            onChange={(v) => set('entryPercent', Math.min(100, v ?? 0))}
            placeholder="0"
          />
        </Line>
        <Line label="Prazo (semanas)">
          <NumberInput value={p.weeks} onChange={(v) => set('weeks', v)} placeholder="–" />
        </Line>
        <Line label="Emitida em">
          <input
            type="date"
            value={p.issuedAt}
            onChange={(e) => e.target.value && set('issuedAt', e.target.value)}
            className={INPUT}
          />
        </Line>
        <Line label="Válida até">
          <input
            type="date"
            value={p.validUntil}
            onChange={(e) => set('validUntil', e.target.value)}
            className={INPUT}
          />
        </Line>
        {totals.entry > 0 && (
          <p className="border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
            {formatMoney(totals.entry)} de entrada
            {totals.remaining > 0 &&
              (paidSteps > 1
                ? ` e ${paidSteps} parcelas de ${formatMoney(Math.round((totals.remaining / paidSteps) * 100) / 100)}, uma por etapa.`
                : ` e ${formatMoney(totals.remaining)} no fim.`)}
          </p>
        )}
      </fieldset>

      <div className="mt-auto flex flex-col gap-2 text-xs text-ink-muted">
        {!locked && <p>Clique em qualquer texto da folha para mudar. O PDF sai com o mesmo conteúdo.</p>}
        <p className="flex items-center gap-1.5">
          <span className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-warn' : 'bg-ok')} />
          {dirty ? 'Salvando…' : 'Salvo'}
        </p>
      </div>
    </aside>
  )
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-h-[46px] items-center gap-3 border-t border-line">
      <span className="flex-1 whitespace-nowrap text-ink-muted">{label}</span>
      <span className="w-[132px] flex-none">{children}</span>
    </label>
  )
}
