import { useEffect, useMemo, useState } from 'react'
import { FolderPlus, GitBranch, Pencil, RefreshCw, X } from 'lucide-react'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { openContextMenu } from '@/components/ui/context-menu'
import { prompt } from '@/components/ui/dialogs'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { useAccesses, useProjects } from './projects-store'
import { ALL } from './projects-ui'
import { SideItem } from './components/SideItem'
import { AccessesView } from './components/AccessesView'
import { RepoCard, RunsPanel } from './components/RepoCard'
import { Attention } from './components/Attention'

type Tab = 'repos' | 'accesses'

/** Projetos: estado dos repositórios por cliente, comandos de um clique e o mapa de acessos. */
export function ProjectsTool() {
  const isActive = useNav((s) => s.tool === 'projects')
  const { config, repos, runs, scanning } = useProjects()
  const [tab, setTab] = useState<Tab>('repos')
  const [group, setGroup] = useState(ALL)
  const accesses = useAccesses((s) => s.entries)

  useEffect(() => {
    void useProjects.getState().load()
  }, [])
  // Ao voltar para a tela, o estado do git pode ter mudado.
  useEffect(() => {
    const s = useProjects.getState()
    if (isActive && s.config && Date.now() - s.scannedAt > 20_000) void s.scan()
  }, [isActive])

  const groups = useMemo(() => config?.groups ?? [], [config])
  const current = groups.find((g) => g.id === group) ?? null
  const shown = current ? repos.filter((r) => r.groupId === current.id) : repos
  // Clientes do mapa de acessos: os dos repositórios mais os que só têm acessos.
  const clients = useMemo(
    () => [...new Set([...groups.map((g) => g.name), ...accesses.map((a) => a.client)])].filter(Boolean),
    [groups, accesses],
  )

  const addFolder = async () => {
    const name = await prompt({
      title: 'De qual cliente é a pasta?',
      label: 'Cliente (existente ou novo). Depois você escolhe a pasta.',
      defaultValue: current?.name ?? '',
      validate: (v) => (v.trim() ? null : 'Informe o nome do cliente.'),
    })
    if (!name) return
    try {
      const next = await api.projects.addFolder(name.trim())
      if (next) useProjects.getState().setConfig(next)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Projetos"
        context={<span className="text-xs text-ink-muted">{repos.length} repositórios</span>}
        actions={
          tab === 'repos' ? (
            <>
              <Button
                variant="outline"
                icon={<RefreshCw size={14} className={cn(scanning && 'animate-spin')} />}
                disabled={scanning}
                onClick={() => void useProjects.getState().scan()}
              >
                Atualizar
              </Button>
              <Button variant="hue" icon={<FolderPlus size={14} />} onClick={() => void addFolder()}>
                Adicionar pasta
              </Button>
            </>
          ) : null
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'repos', label: 'Repositórios e comandos' },
          { id: 'accesses', label: 'Acessos', badge: accesses.length || undefined },
        ]}
      />
      {tab === 'repos' ? (
        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[190px] flex-none flex-col gap-0.5 overflow-y-auto border-r border-line p-2.5">
            <div className="px-2.5 pb-1 text-xs font-semibold text-ink-faint">Clientes</div>
            <SideItem label="Todos" count={repos.length} active={!current} onClick={() => setGroup(ALL)} />
            {groups.map((g) => (
              <SideItem
                key={g.id}
                label={g.name}
                count={repos.filter((r) => r.groupId === g.id).length}
                active={current?.id === g.id}
                onClick={() => setGroup(g.id)}
                onContextMenu={(e) =>
                  openContextMenu(e, [
                    {
                      label: 'Renomear cliente',
                      icon: <Pencil size={14} />,
                      onSelect: async () => {
                        const name = await prompt({ title: 'Renomear cliente', defaultValue: g.name })
                        if (name?.trim())
                          useProjects.getState().setConfig(await api.projects.renameGroup(g.id, name.trim()))
                      },
                    },
                    ...g.folders.map((f) => ({
                      label: `Tirar a pasta ${f.split(/[\\/]/).slice(-2).join('/')}`,
                      icon: <X size={14} />,
                      onSelect: async () =>
                        useProjects.getState().setConfig(await api.projects.removeFolder(g.id, f)),
                    })),
                  ])
                }
              />
            ))}
            <Attention repos={shown} />
          </aside>

          <main className="min-w-0 flex-1 overflow-y-auto px-5 py-4">
            {groups.length === 0 ? (
              <Empty onAdd={() => void addFolder()} />
            ) : (
              <div className="flex flex-col gap-3.5">
                <div className="flex items-baseline gap-2.5">
                  <b className="text-[15px]">{current?.name ?? 'Todos os clientes'}</b>
                  <span className="min-w-0 truncate text-xs text-ink-faint">
                    {shown.length} repositório{shown.length === 1 ? '' : 's'}
                    {current ? ` · ${current.folders.join(' · ')}` : ''}
                  </span>
                </div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
                  {shown.map((r) => (
                    <RepoCard key={r.path} repo={r} runs={runs} />
                  ))}
                </div>
                {shown.length === 0 && !scanning && (
                  <p className="text-ink-muted">Nenhum repositório git nas pastas deste cliente.</p>
                )}
              </div>
            )}
          </main>

          <RunsPanel runs={runs} />
        </div>
      ) : (
        <AccessesView clients={clients} groups={groups} />
      )}
    </div>
  )
}

function Empty({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
      <GitBranch size={28} className="text-hue" />
      <h2 className="text-base font-semibold">Veja todos os seus repositórios de uma vez</h2>
      <p className="max-w-md text-ink-muted">
        Adicione a pasta de um repositório, ou a pasta onde ficam os repositórios de um cliente. O app mostra
        branch, alterações sem commit e o último commit de cada um, e transforma os scripts em botões.
      </p>
      <Button variant="hue" icon={<FolderPlus size={14} />} onClick={onAdd}>
        Adicionar pasta
      </Button>
    </div>
  )
}
