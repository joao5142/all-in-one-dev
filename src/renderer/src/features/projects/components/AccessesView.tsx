import { useEffect, useState } from 'react'
import { Check, FolderOpen, Lock, Pencil, Plus, ShieldAlert, TriangleAlert } from 'lucide-react'
import { ACCESS_FIELDS, type AccessEntry } from '@shared/projects'
import { Button, IconButton } from '@/components/ui/Button'
import { confirm, prompt } from '@/components/ui/dialogs'
import { Modal } from '@/components/ui/Modal'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { localDay } from '@/lib/time'
import { useAccesses } from '../projects-store'
import { REVIEW_DAYS, DAY, INPUT } from '../projects-ui'
import { Chip } from './Chip'
import { SideItem } from './SideItem'

export function AccessesView({
  clients,
  groups,
}: {
  clients: string[]
  groups: Array<{ id: string; name: string }>
}) {
  const entries = useAccesses((s) => s.entries)
  const [client, setClient] = useState(clients[0] ?? '')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Partial<AccessEntry> | null>(null)
  const [loose, setLoose] = useState<string[]>([])
  const selected = clients.includes(client) ? client : (clients[0] ?? '')
  const groupId = groups.find((g) => g.name === selected)?.id

  useEffect(() => {
    let alive = true
    setLoose([])
    if (groupId)
      void api.projects.looseFiles(groupId).then(
        (l) => alive && setLoose(l),
        () => undefined,
      )
    return () => {
      alive = false
    }
  }, [groupId])

  const today = localDay()
  const q = query.trim().toLowerCase()
  const shown = entries
    .filter((e) => e.client === selected)
    .filter(
      (e) => !q || `${e.system} ${e.environment} ${e.login} ${e.where} ${e.note}`.toLowerCase().includes(q),
    )
    .sort((a, b) => a.system.localeCompare(b.system) || a.environment.localeCompare(b.environment))
  const daysSince = (day: string): number | null =>
    day ? Math.floor((new Date(today).getTime() - new Date(day).getTime()) / DAY) : null

  const newClient = async () => {
    const name = await prompt({ title: 'Novo cliente no mapa de acessos', label: 'Nome do cliente' })
    if (name?.trim()) {
      setClient(name.trim())
      setEditing({ client: name.trim() })
    }
  }

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-[190px] flex-none flex-col gap-0.5 overflow-y-auto border-r border-line p-2.5">
        <div className="px-2.5 pb-1 text-xs font-semibold text-ink-faint">Clientes</div>
        {clients.map((c) => (
          <SideItem
            key={c}
            label={c}
            count={entries.filter((e) => e.client === c).length}
            active={c === selected}
            onClick={() => setClient(c)}
          />
        ))}
        <button
          type="button"
          onClick={() => void newClient()}
          className="flex h-8 items-center gap-1.5 px-2.5 text-xs text-hue hover:underline"
        >
          <Plus size={12} /> Cliente
        </button>
        <p className="px-2.5 pt-3 text-xs text-ink-faint">
          Confira cada acesso de tempos em tempos: os com mais de {REVIEW_DAYS} dias ficam marcados.
        </p>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto px-6 py-4">
        {!selected ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
            <Lock size={28} className="text-hue" />
            <h2 className="text-base font-semibold">Onde está cada senha</h2>
            <p className="max-w-md text-ink-muted">
              Um mapa por cliente: sistema, ambiente, login e em que lugar do seu gerenciador de senhas a
              senha está. A senha em si nunca fica aqui.
            </p>
            <Button variant="hue" icon={<Plus size={14} />} onClick={() => void newClient()}>
              Primeiro cliente
            </Button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2.5">
              <b className="text-[15px]">{selected}</b>
              <span className="text-xs text-ink-faint">{shown.length} acessos</span>
              <span className="flex-1" />
              <input
                aria-label="Buscar acessos"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar sistema ou ambiente…"
                className={cn(INPUT, 'w-[240px]')}
              />
              <Button
                variant="hue"
                icon={<Plus size={14} />}
                onClick={() => setEditing({ client: selected })}
              >
                Novo acesso
              </Button>
            </div>
            <p className="flex gap-2 rounded-lg border border-hue/30 bg-hue/10 px-3 py-2.5 text-xs">
              <ShieldAlert size={15} className="mt-px flex-none text-hue" />
              <span>
                Aqui não ficam senhas, tokens nem chaves: só <b>onde</b> encontrar cada um. Um campo que
                parecer segredo é recusado ao salvar. O assistente não lê este mapa.
              </span>
            </p>

            {shown.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-line bg-surface-1">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="text-left text-xs text-ink-faint">
                      {['Sistema', 'Ambiente', 'Login', 'Onde está a senha', 'Observação', 'Conferido'].map(
                        (h) => (
                          <th key={h} scope="col" className="border-b border-line px-3 py-2 font-semibold">
                            {h}
                          </th>
                        ),
                      )}
                      <th scope="col" className="w-[76px] border-b border-line">
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((e) => {
                      const days = daysSince(e.reviewedAt)
                      const old = days === null || days > REVIEW_DAYS
                      return (
                        <tr key={e.id} className="group align-top">
                          <td className="border-b border-line px-3 py-2.5 font-semibold">{e.system}</td>
                          <td className="border-b border-line px-3 py-2.5">
                            {e.environment ? (
                              <Chip tone="muted">{e.environment}</Chip>
                            ) : (
                              <span className="text-ink-faint">—</span>
                            )}
                          </td>
                          <td className="break-all border-b border-line px-3 py-2.5 font-mono text-xs">
                            {e.login || '—'}
                          </td>
                          <td className="border-b border-line px-3 py-2.5">
                            <span className="flex gap-1.5">
                              <Lock size={13} className="mt-0.5 flex-none text-hue" />
                              {e.where || <span className="text-ink-faint">não informado</span>}
                            </span>
                          </td>
                          <td className="border-b border-line px-3 py-2.5 text-xs text-ink-muted">
                            {e.note}
                          </td>
                          <td
                            className={cn(
                              'whitespace-nowrap border-b border-line px-3 py-2.5 text-xs',
                              old ? 'text-warn' : 'text-ink-faint',
                            )}
                          >
                            {days === null
                              ? 'nunca'
                              : days === 0
                                ? 'hoje'
                                : `há ${days} dia${days === 1 ? '' : 's'}`}
                          </td>
                          <td className="border-b border-line px-1 py-1.5">
                            <span className="flex justify-end opacity-40 focus-within:opacity-100 group-hover:opacity-100">
                              <IconButton
                                label="Marcar como conferido hoje"
                                onClick={() => useAccesses.getState().markReviewed(e.id, today)}
                              >
                                <Check size={14} />
                              </IconButton>
                              <IconButton label="Editar acesso" onClick={() => setEditing(e)}>
                                <Pencil size={14} />
                              </IconButton>
                            </span>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {shown.length === 0 && (
              <p className="text-ink-muted">
                {q ? 'Nenhum acesso com essa busca.' : 'Nenhum acesso deste cliente ainda.'}
              </p>
            )}

            {loose.length > 0 && (
              <div className="flex flex-col gap-2 rounded-xl border border-warn/45 bg-warn/10 p-3.5">
                <div className="flex items-center gap-2 font-semibold">
                  <TriangleAlert size={16} className="text-warn" />
                  {loose.length} arquivo{loose.length === 1 ? '' : 's'} com cara de senha nas pastas do
                  cliente
                </div>
                <p className="text-xs text-ink-muted">
                  O app olhou só o nome do arquivo, nunca o conteúdo. Passe os dados para o seu gerenciador de
                  senhas e apague o arquivo.
                </p>
                {loose.map((f) => (
                  <div key={f} className="flex items-center gap-2 font-mono text-xs">
                    <span className="min-w-0 flex-1 truncate" title={f}>
                      {f}
                    </span>
                    <button
                      type="button"
                      onClick={() => void api.projects.reveal(f).catch((e) => toast.error(errorMessage(e)))}
                      className="flex flex-none items-center gap-1 font-sans text-hue hover:underline"
                    >
                      <FolderOpen size={12} /> Mostrar na pasta
                    </button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      {editing && <AccessDialog entry={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}

function AccessDialog({ entry, onClose }: { entry: Partial<AccessEntry>; onClose: () => void }) {
  const [draft, setDraft] = useState<Partial<AccessEntry>>(entry)
  const [error, setError] = useState<string | null>(null)
  const HINT: Partial<Record<keyof AccessEntry, string>> = {
    system: 'AWS · console, Banco MySQL, GitLab…',
    environment: 'produção, homologação…',
    login: 'usuário ou e-mail (nunca a senha)',
    where: 'Bitwarden › Cliente › AWS prod',
    note: 'MFA no celular, só pela VPN…',
  }
  const save = () => {
    const problem = useAccesses.getState().save({
      ...draft,
      client: draft.client ?? '',
      reviewedAt: draft.reviewedAt || localDay(),
    })
    if (problem) return setError(problem)
    onClose()
  }
  const remove = async () => {
    if (!entry.id) return
    const ok = await confirm({
      title: `Excluir o acesso “${entry.system}”?`,
      confirmLabel: 'Excluir',
      danger: true,
    })
    if (!ok) return
    useAccesses.getState().remove(entry.id)
    onClose()
  }
  return (
    <Modal
      title={entry.id ? 'Editar acesso' : `Novo acesso · ${entry.client}`}
      onClose={onClose}
      width="max-w-[560px]"
      footer={
        <>
          {entry.id && (
            <Button variant="danger" className="mr-auto" onClick={() => void remove()}>
              Excluir
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="primary" onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3 text-[13px]"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {ACCESS_FIELDS.map(([key, label], i) => (
          <label key={key} className="flex flex-col gap-1 text-xs font-semibold text-ink-faint">
            {label}
            <input
              autoFocus={i === 0}
              value={String(draft[key] ?? '')}
              onChange={(e) => {
                setDraft({ ...draft, [key]: e.target.value })
                setError(null)
              }}
              placeholder={HINT[key]}
              className={cn(INPUT, 'w-full font-normal text-ink')}
            />
          </label>
        ))}
        {error && (
          <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]">
            {error}
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  )
}
