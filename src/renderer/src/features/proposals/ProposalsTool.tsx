import { useEffect, useState } from 'react'
import { ArrowLeft, Briefcase, Copy, FileDown, FolderOpen, Plus, Trash2 } from 'lucide-react'
import { isoDay } from '@shared/proposals'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { api } from '@/lib/api'
import { Overview } from './components/Overview'
import { Sheet } from './components/Sheet'
import { SidePanel } from './components/SidePanel'
import { exportPdf, removeProposal } from './proposal-flow'
import { useProposals } from './proposals-store'
import { useProjectHours } from './useProjectHours'

/** Propostas e orçamentos: em que pé está cada uma, e a folha do cliente, editada no lugar. */
export function ProposalsTool() {
  const isActive = useNav((s) => s.tool === 'proposals')
  const { loaded, proposals, activeId, dirty } = useProposals()
  const { create, select, duplicate } = useProposals.getState()
  const active = proposals.find((p) => p.id === activeId) ?? null
  const hours = useProjectHours(proposals, isActive && !active)
  const [busy, setBusy] = useState(false)
  const today = isoDay(new Date())

  useEffect(() => {
    void useProposals.getState().load()
    // Rascunho criado pelo assistente: aparece sem precisar reabrir a tela.
    return api.proposals.onChanged(() => void useProposals.getState().reload())
  }, [])
  // Sair da tela grava na hora o que estiver pendente.
  useEffect(() => {
    if (!isActive) void useProposals.getState().flush()
  }, [isActive])
  useEffect(() => {
    const onLeave = () => void useProposals.getState().flush()
    window.addEventListener('beforeunload', onLeave)
    return () => window.removeEventListener('beforeunload', onLeave)
  }, [])

  const folder = {
    label: 'Abrir a pasta Propostas',
    icon: <FolderOpen size={14} />,
    onSelect: () => void api.proposals.reveal(),
  }

  if (active) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader
          title="Propostas"
          context={
            <>
              <Button variant="ghost" icon={<ArrowLeft size={14} />} onClick={() => select(null)}>
                Todas
              </Button>
              <span className="truncate text-[13px] font-medium">{active.title || 'Sem título'}</span>
            </>
          }
          actions={
            <Button
              variant="hue"
              icon={<FileDown size={14} />}
              disabled={busy}
              onClick={() => {
                setBusy(true)
                void exportPdf(active).finally(() => setBusy(false))
              }}
            >
              Gerar PDF
            </Button>
          }
          menu={[
            {
              label: 'Duplicar como nova',
              icon: <Copy size={14} />,
              onSelect: () => duplicate(active.id),
            },
            folder,
            'separator',
            {
              label: 'Excluir',
              icon: <Trash2 size={14} />,
              danger: true,
              onSelect: () => void removeProposal(active),
            },
          ]}
        />
        <div className="flex min-h-0 flex-1">
          <Sheet key={active.id} proposal={active} />
          <SidePanel proposal={active} dirty={dirty} today={today} />
        </div>
      </div>
    )
  }

  const add = (
    <Button variant="hue" icon={<Plus size={14} />} onClick={create}>
      Nova proposta
    </Button>
  )
  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Propostas" actions={add} menu={[folder]} />
      {proposals.length > 0 ? (
        <Overview proposals={proposals} today={today} hours={hours} />
      ) : (
        loaded && (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <Briefcase size={28} className="text-hue" />
            <h2 className="text-base font-semibold">Monte a primeira proposta</h2>
            <p className="max-w-md text-ink-muted">
              Você escreve direto na folha que o cliente recebe, com a sua marca. Aprovada, ela vira projeto
              nas Horas.
            </p>
            {add}
          </div>
        )
      )}
    </div>
  )
}
