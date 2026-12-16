import { useState } from 'react'
import { Copy, FileDown, FolderOpen } from 'lucide-react'
import { formatMoney } from '@shared/hours'
import { addDays, proposalState, proposalTotals, type Proposal } from '@shared/proposals'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { toast } from '@/lib/toast'
import { useHours } from '@/features/hours'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { useProposals } from '../proposals-store'
import { short, dateBr } from '../proposals-ui'

export function Summary({
  proposal: p,
  dirty,
  today,
}: {
  proposal: Proposal
  dirty: boolean
  today: string
}) {
  const totals = proposalTotals(p)
  const state = proposalState(p, today)
  const { patch, duplicate, flush } = useProposals.getState()
  const [busy, setBusy] = useState(false)
  const paidSteps = p.billing !== 'fixed' ? p.steps.length : 0

  const exportPdf = async () => {
    setBusy(true)
    try {
      await flush()
      const saved = await api.proposals.exportPdf(p)
      if (saved) toast.success(`PDF salvo em ${saved}`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const approve = async () => {
    const ok = await confirm({
      title: 'Marcar como aprovada?',
      message:
        'A proposta fica travada como foi aceita e uma cópia do PDF vai para Propostas/PDF, dentro da biblioteca.',
      confirmLabel: 'Aprovar',
    })
    if (!ok) return
    setBusy(true)
    try {
      const approved: Proposal = { ...p, status: 'approved' }
      const approvedPdf = await api.proposals.archivePdf(approved)
      patch(p.id, { status: 'approved', approvedPdf })
      await flush()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const createProject = async () => {
    // Por hora vira projeto por hora; valor fechado vira "só registro" guardando as horas para consulta.
    const project = await useHours
      .getState()
      .saveProject(
        p.billing === 'hourly'
          ? { name: p.title, client: p.client, billing: 'hourly', hourlyRate: p.hourlyRate }
          : { name: p.title, client: p.client, billing: 'log', trackHours: true },
      )
    if (!project) return
    patch(p.id, { hoursProjectId: project.id })
    toast.success(`Projeto "${project.name}" criado nas Horas.`)
  }

  const steps: Array<[string, boolean, boolean]> = [
    ['Rascunho', true, state === 'draft'],
    ['Enviada ao cliente', p.status !== 'draft', state === 'sent' || state === 'expired'],
    [
      p.status === 'rejected' ? 'Recusada' : 'Aprovada',
      p.status === 'approved' || p.status === 'rejected',
      false,
    ],
  ]

  return (
    <ResizablePane
      as="aside"
      id="proposals.summary"
      side="right"
      label="resumo da proposta"
      defaultSize={256}
      min={240}
      max={420}
      className="flex flex-col gap-3 overflow-y-auto border-l border-line px-4 py-5"
    >
      <div className="rounded-xl bg-hue p-4 text-on-accent">
        <div className="text-xs opacity-85">Investimento total</div>
        <div className="font-mono text-2xl font-bold">{short(totals.total)}</div>
        <div className="text-xs opacity-85">
          {[
            totals.hours ? `${String(totals.hours).replace('.', ',')} h` : '',
            p.weeks ? `${String(p.weeks).replace('.', ',')} semanas` : '',
            `${p.steps.length} etapa${p.steps.length === 1 ? '' : 's'}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </div>
      </div>

      <dl className="flex flex-col gap-1.5 text-xs text-ink-muted">
        <Row label="Número" value={p.number} />
        {totals.entry > 0 && <Row label={`Entrada (${p.entryPercent}%)`} value={formatMoney(totals.entry)} />}
        {totals.entry > 0 && paidSteps > 0 && (
          <Row
            label="Restante, por etapa"
            value={formatMoney(Math.round((totals.remaining / paidSteps) * 100) / 100)}
          />
        )}
        {p.validUntil && (
          <Row
            label={state === 'expired' ? 'Venceu em' : 'Válida até'}
            value={dateBr(p.validUntil)}
            warn={state === 'expired'}
          />
        )}
      </dl>

      <ol className="flex flex-col gap-2 border-t border-line pt-3">
        {steps.map(([label, done, current], i) => (
          <li
            key={label}
            className={cn('flex items-center gap-2 text-xs', done ? 'text-ink' : 'text-ink-faint')}
          >
            <span
              className={cn(
                'flex h-[18px] w-[18px] flex-none items-center justify-center rounded-full border-[1.5px] font-mono text-[10px] font-semibold',
                done ? 'border-hue bg-hue/15' : 'border-line',
              )}
            >
              {i + 1}
            </span>
            <span className={cn(current && 'font-semibold')}>
              {label}
              {i === 1 && state === 'expired' ? ' (validade vencida)' : ''}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-auto flex flex-col gap-2 pt-3">
        <Button variant="hue" icon={<FileDown size={14} />} disabled={busy} onClick={() => void exportPdf()}>
          Gerar PDF
        </Button>
        {p.status === 'draft' && (
          <Button variant="outline" onClick={() => patch(p.id, { status: 'sent' })}>
            Marcar como enviada
          </Button>
        )}
        {p.status === 'sent' && (
          <>
            <Button variant="outline" disabled={busy} onClick={() => void approve()}>
              Marcar como aprovada
            </Button>
            <div className="flex gap-2">
              <Button variant="ghost" className="flex-1" onClick={() => patch(p.id, { status: 'rejected' })}>
                Recusada
              </Button>
              <Button variant="ghost" className="flex-1" onClick={() => patch(p.id, { status: 'draft' })}>
                Voltar a rascunho
              </Button>
            </div>
            {state === 'expired' && (
              <Button variant="ghost" onClick={() => patch(p.id, { validUntil: addDays(today, 30) })}>
                Renovar a validade por 30 dias
              </Button>
            )}
          </>
        )}
        {p.status === 'rejected' && (
          <Button variant="ghost" onClick={() => patch(p.id, { status: 'draft' })}>
            Reabrir como rascunho
          </Button>
        )}
        {p.status === 'approved' && !p.hoursProjectId && (
          <Button variant="outline" onClick={() => void createProject()}>
            Criar projeto nas Horas
          </Button>
        )}
        {p.status === 'approved' && p.hoursProjectId && (
          <Button variant="outline" onClick={() => useNav.getState().go('hours')}>
            Abrir as Horas
          </Button>
        )}
        {p.approvedPdf && (
          <Button
            variant="ghost"
            icon={<FolderOpen size={14} />}
            onClick={() => void api.proposals.reveal(p.approvedPdf!)}
          >
            PDF aprovado
          </Button>
        )}
        <Button variant="ghost" icon={<Copy size={14} />} onClick={() => duplicate(p.id)}>
          Duplicar como nova
        </Button>
        <p className="flex items-center gap-1.5 text-[11px] text-ink-faint">
          <span className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-warn' : 'bg-ok')} />
          {dirty ? 'Salvando…' : 'Salvo em Propostas/propostas.json'}
        </p>
      </div>
    </ResizablePane>
  )
}

function Row({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex gap-2">
      <dt className="min-w-0 flex-1">{label}</dt>
      <dd className={cn('font-mono', warn ? 'text-warn' : 'text-ink')}>{value}</dd>
    </div>
  )
}
