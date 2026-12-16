import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  GitBranch,
  Lock,
  Play,
  Plus,
  Settings2,
  Square,
  Terminal,
  Trash2,
  X,
} from 'lucide-react'
import { newId, type CustomCommand, type RepoStatus, type RunInfo } from '@shared/projects'
import { Button, IconButton } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { relativeTime } from '@/lib/time'
import { useProjects } from '../projects-store'
import { DAY, INPUT, isStale } from '../projects-ui'
import { Chip } from './Chip'

export function RepoCard({ repo, runs }: { repo: RepoStatus; runs: RunInfo[] }) {
  const [editing, setEditing] = useState(false)
  const stale = isStale(repo)
  const running = (text: string) => runs.find((r) => r.running && r.repo === repo.path && r.text === text)

  return (
    <article className="flex min-w-0 flex-col gap-2.5 rounded-xl border border-line bg-surface-1 p-3.5">
      <div className="flex items-center gap-2">
        <span className="min-w-0 truncate font-mono text-[13.5px] font-semibold" title={repo.path}>
          {repo.name}
        </span>
        {repo.branch && (
          <span className="inline-flex h-[22px] min-w-0 items-center gap-1 rounded-full bg-surface-2 px-2 font-mono text-xs text-ink-muted">
            <GitBranch size={11} className="flex-none" />
            <span className="truncate">{repo.branch}</span>
          </span>
        )}
        <span className="flex-1" />
        <IconButton
          label="Abrir no VS Code"
          className="h-7 w-7 flex-none border border-line"
          onClick={() =>
            void api.projects
              .openEditor(repo.path)
              .then((r) => r === 'folder' && toast.info('Não achei o comando “code”; abri a pasta.'))
              .catch((e) => toast.error(errorMessage(e)))
          }
        >
          <ExternalLink size={14} />
        </IconButton>
        <IconButton
          label="Terminal nesta pasta"
          className="h-7 w-7 flex-none border border-line"
          onClick={() => void api.projects.openTerminal(repo.path).catch((e) => toast.error(errorMessage(e)))}
        >
          <Terminal size={14} />
        </IconButton>
      </div>

      {repo.error ? (
        <p className="text-xs text-danger">Não consegui ler o git: {repo.error}</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {repo.changed > 0 ? (
              <Chip tone="warn">
                {repo.changed} alterado{repo.changed === 1 ? '' : 's'}
              </Chip>
            ) : (
              <Chip tone="ok">limpo</Chip>
            )}
            {repo.ahead > 0 && (
              <Chip tone="warn">
                <ArrowUp size={11} /> {repo.ahead} para enviar
              </Chip>
            )}
            {repo.behind > 0 && (
              <Chip tone="muted">
                <ArrowDown size={11} /> {repo.behind} para puxar
              </Chip>
            )}
            {!repo.upstream && <Chip tone="muted">sem remota</Chip>}
          </div>
          <div className={cn('truncate text-xs', stale ? 'text-warn' : 'text-ink-faint')}>
            {repo.lastCommit
              ? `${stale ? `parado há ${Math.floor((Date.now() - new Date(repo.lastCommit.date).getTime()) / DAY)} dias` : relativeTime(new Date(repo.lastCommit.date).getTime())} · “${repo.lastCommit.subject}”`
              : 'Nenhum commit ainda'}
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5">
        {repo.commands.map((c) => {
          const run = running(c.text)
          return (
            <button
              key={c.id}
              type="button"
              title={run ? `Rodando: ${c.text} (clique para parar)` : c.text}
              onClick={() =>
                run ? useProjects.getState().stop(run.id) : void useProjects.getState().run(repo.path, c.id)
              }
              className={cn(
                'inline-flex h-[26px] items-center gap-1.5 rounded-md border px-2 font-mono text-xs font-medium',
                run ? 'border-ok/50 bg-ok/15' : 'border-line bg-bg hover:border-ink-faint',
              )}
            >
              {run ? (
                <span className="h-[7px] w-[7px] rounded-full bg-ok" />
              ) : (
                <Play size={10} className="text-ink-muted" />
              )}
              {c.label}
            </button>
          )
        })}
        {repo.commands.length === 0 && <span className="text-xs text-ink-faint">Nenhum comando.</span>}
        <span className="flex-1" />
        <IconButton
          label="Comandos deste repositório"
          className="h-[26px] w-[26px]"
          onClick={() => setEditing(true)}
        >
          <Settings2 size={13} />
        </IconButton>
      </div>
      {editing && <CommandsDialog repo={repo} onClose={() => setEditing(false)} />}
    </article>
  )
}

function CommandsDialog({ repo, onClose }: { repo: RepoStatus; onClose: () => void }) {
  const saved = useProjects((s) => s.config?.commands[repo.path]) ?? []
  const [list, setList] = useState<CustomCommand[]>(
    saved.length ? saved : [{ id: newId('c-'), label: '', command: '' }],
  )
  const patch = (id: string, p: Partial<CustomCommand>) =>
    setList(list.map((c) => (c.id === id ? { ...c, ...p } : c)))
  const save = async () => {
    try {
      useProjects.getState().setConfig(
        await api.projects.saveCommands(
          repo.path,
          list.filter((c) => c.label.trim() && c.command.trim()),
        ),
      )
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  return (
    <Modal
      title={`Comandos de ${repo.name}`}
      onClose={onClose}
      width="max-w-[640px]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={() => void save()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5 text-[13px]">
        <p className="text-ink-muted">
          Os scripts do <code>package.json</code> e o <code>docker compose</code> já viram botões sozinhos.
          Aqui entram os seus: o comando roda na pasta do repositório, como se fosse digitado no terminal.
        </p>
        {list.map((c) => (
          <div key={c.id} className="flex gap-2">
            <input
              aria-label="Nome do botão"
              value={c.label}
              onChange={(e) => patch(c.id, { label: e.target.value })}
              placeholder="Nome (ex.: migrate)"
              className={cn(INPUT, 'w-[170px] flex-none')}
            />
            <input
              aria-label="Comando"
              value={c.command}
              onChange={(e) => patch(c.id, { command: e.target.value })}
              placeholder="php artisan migrate"
              className={cn(INPUT, 'min-w-0 flex-1 font-mono')}
              spellCheck={false}
            />
            <IconButton label="Remover comando" onClick={() => setList(list.filter((x) => x.id !== c.id))}>
              <Trash2 size={14} />
            </IconButton>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setList([...list, { id: newId('c-'), label: '', command: '' }])}
          className="flex items-center gap-1 self-start text-xs text-hue hover:underline"
        >
          <Plus size={12} /> Comando
        </button>
      </div>
    </Modal>
  )
}

export function RunsPanel({ runs }: { runs: RunInfo[] }) {
  const active = runs.filter((r) => r.running).length
  return (
    <ResizablePane
      as="aside"
      id="projects.runs"
      side="right"
      label="comandos em execução"
      defaultSize={320}
      min={260}
      max={720}
      className="flex flex-col gap-2.5 overflow-y-auto border-l border-line p-4"
    >
      <div className="flex items-center gap-2">
        <b>Rodando agora</b>
        <span
          className={cn(
            'rounded-full px-2 font-mono text-xs',
            active ? 'bg-ok/15 text-ok' : 'bg-surface-2 text-ink-muted',
          )}
        >
          {active}
        </span>
      </div>
      {runs.length === 0 && (
        <p className="text-xs text-ink-faint">
          Clique num comando de um repositório (dev, test, docker up…) e a saída aparece aqui.
        </p>
      )}
      {runs.map((r) => (
        <div key={r.id} className="flex-none overflow-hidden rounded-xl border border-line">
          <div className="flex items-center gap-2 bg-surface-2 px-2.5 py-1.5">
            <span
              className={cn(
                'h-[7px] w-[7px] flex-none rounded-full',
                r.running ? 'bg-ok' : r.exitCode === 0 || r.exitCode === null ? 'bg-ink-faint' : 'bg-danger',
              )}
            />
            <span
              className="min-w-0 flex-1 truncate font-mono text-xs font-medium"
              title={`${r.repo}\n${r.text}`}
            >
              {r.repoName} · {r.label}
            </span>
            {r.url && (
              <button
                type="button"
                title={`Abrir ${r.url} no navegador`}
                onClick={() => void api.projects.openUrl(r.url!).catch((e) => toast.error(errorMessage(e)))}
                className="flex-none text-xs text-hue underline underline-offset-2"
              >
                :{/:(\d+)/.exec(r.url)?.[1]}
              </button>
            )}
            {r.running ? (
              <button
                type="button"
                onClick={() => useProjects.getState().stop(r.id)}
                className="flex h-6 flex-none items-center gap-1 rounded-md border border-line px-2 text-xs text-danger hover:bg-danger/10"
              >
                <Square size={9} /> Parar
              </button>
            ) : (
              <>
                <span className="flex-none text-xs text-ink-faint">
                  {r.exitCode === 0 ? 'terminou' : r.exitCode === null ? 'parado' : `erro ${r.exitCode}`}
                </span>
                <IconButton
                  label="Tirar da lista"
                  className="h-6 w-6"
                  onClick={() => useProjects.getState().dismiss(r.id)}
                >
                  <X size={12} />
                </IconButton>
              </>
            )}
          </div>
          <LogView text={r.output} />
        </div>
      ))}
      <p className="mt-auto flex gap-2 rounded-lg border border-hue/30 bg-hue/10 px-3 py-2.5 text-xs">
        <Lock size={14} className="mt-px flex-none text-hue" />
        <span>
          O app só lê o estado do git (status e log): não faz commit, push nem pull. Os comandos rodam quando
          você clica e param ao fechar o app.
        </span>
      </p>
    </ResizablePane>
  )
}

/** Fim da saída de um comando; acompanha o final enquanto chega texto. */
function LogView({ text }: { text: string }) {
  const [el, setEl] = useState<HTMLPreElement | null>(null)
  useEffect(() => {
    if (el) el.scrollTop = el.scrollHeight
  }, [el, text])
  return (
    <pre
      ref={setEl}
      className="max-h-[220px] overflow-auto whitespace-pre-wrap break-all bg-bg p-2.5 font-mono text-[11.5px] leading-relaxed text-ink-muted"
    >
      {text.slice(-8000) || 'Iniciando…'}
    </pre>
  )
}
