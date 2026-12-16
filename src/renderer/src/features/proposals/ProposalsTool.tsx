import { useEffect, useMemo, useState } from 'react'
import { Briefcase, FolderOpen, Plus, Search } from 'lucide-react'
import { isoDay, proposalState, proposalTotals } from '@shared/proposals'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { api } from '@/lib/api'
import { useProposals } from './proposals-store'
import { short } from './proposals-ui'
import { Summary } from './components/Summary'
import { Editor } from './components/Editor'
import { ListItem, Stat } from './components/ListItem'

/** Propostas e orçamentos: escopo em etapas, valor, PDF com a marca e o caminho até virar projeto nas Horas. */
export function ProposalsTool() {
  const isActive = useNav((s) => s.tool === 'proposals')
  const { loaded, proposals, activeId, dirty } = useProposals()
  const [query, setQuery] = useState('')
  const active = proposals.find((p) => p.id === activeId) ?? null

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

  const today = isoDay(new Date())
  const stats = useMemo(() => {
    let open = 0
    let approved = 0
    for (const p of proposals) {
      const state = proposalState(p, today)
      if (state === 'sent' || state === 'draft') open += proposalTotals(p).total
      if (state === 'approved' && p.issuedAt.startsWith(today.slice(0, 4)))
        approved += proposalTotals(p).total
    }
    return { open, approved }
  }, [proposals, today])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q
      ? proposals.filter((p) => `${p.title} ${p.client} ${p.number}`.toLowerCase().includes(q))
      : proposals
  }, [proposals, query])

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Propostas"
        context={<span className="text-xs text-ink-muted">{proposals.length} propostas</span>}
        actions={
          <Button variant="hue" icon={<Plus size={14} />} onClick={() => useProposals.getState().create()}>
            Nova proposta
          </Button>
        }
        menu={[
          {
            label: 'Abrir a pasta Propostas',
            icon: <FolderOpen size={14} />,
            onSelect: () => void api.proposals.reveal(),
          },
        ]}
      />
      <div className="flex min-h-0 flex-1">
        <ResizablePane
          as="aside"
          id="proposals.list"
          side="left"
          label="lista de propostas"
          defaultSize={264}
          min={220}
          max={460}
          className="flex flex-col border-r border-line"
        >
          <div className="grid flex-none grid-cols-2 gap-1.5 p-2.5 pb-1.5">
            <Stat label="Em aberto" value={short(stats.open)} />
            <Stat label={`Aprovado em ${today.slice(0, 4)}`} value={short(stats.approved)} />
          </div>
          <label className="relative mx-2.5 mb-1.5 block flex-none">
            <span className="sr-only">Buscar propostas</span>
            <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por título, cliente ou número…"
              className="h-8 w-full rounded-lg border border-line bg-surface-1 pl-8 pr-2.5 outline-hidden focus:border-ink-faint"
            />
          </label>
          <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
            {shown.map((p) => (
              <ListItem key={p.id} proposal={p} active={p.id === activeId} today={today} />
            ))}
            {loaded && shown.length === 0 && (
              <p className="px-2 py-4 text-ink-muted">
                {proposals.length === 0 ? 'Nenhuma proposta ainda.' : 'Nenhuma proposta com essa busca.'}
              </p>
            )}
          </div>
        </ResizablePane>

        {active ? (
          <>
            <Editor key={active.id} proposal={active} />
            <Summary proposal={active} dirty={dirty} today={today} />
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <Briefcase size={28} className="text-hue" />
            <h2 className="text-base font-semibold">Monte a primeira proposta</h2>
            <p className="max-w-md text-ink-muted">
              Descreva o escopo em etapas, escolha cobrar por hora, por etapa ou um valor fechado, e gere o
              PDF com a sua marca. Aprovada, ela vira projeto nas Horas.
            </p>
            <Button variant="hue" icon={<Plus size={14} />} onClick={() => useProposals.getState().create()}>
              Nova proposta
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
