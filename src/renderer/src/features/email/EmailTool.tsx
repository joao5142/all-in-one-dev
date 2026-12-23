import { useEffect, useState } from 'react'
import { Inbox, Loader2, Plus, RefreshCw, Search, Settings2 } from 'lucide-react'
import { messageKey, type EmailAccount, type EmailHeader } from '@shared/email'
import { useNav } from '@/app/nav-store'
import { Button, IconButton } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { AccountDialog } from './AccountDialog'
import { shortDate } from './email-dates'
import { accountTone, useEmail } from './email-store'
import { AttachmentMark, MessageView } from './MessageView'

const STALE_MS = 2 * 60_000
const POLL_MS = 5 * 60_000

export function EmailTool() {
  const visible = useNav((s) => s.tool === 'email')
  const { accounts, accountId, list, loading, updatedAt, selected, message, opening, error } = useEmail()
  const [editing, setEditing] = useState<EmailAccount | 'new' | null>(null)
  const [query, setQuery] = useState('')

  useEffect(() => {
    void useEmail
      .getState()
      .loadAccounts()
      .catch((err) => toast.error(errorMessage(err)))
  }, [])

  // Só busca com a tela aberta: ao entrar (se já passou um tempo) e a cada 5 minutos.
  const ready = !!accounts?.length
  useEffect(() => {
    if (!visible || !ready) return
    const { updatedAt: last, refresh } = useEmail.getState()
    if (!last || Date.now() - last > STALE_MS) void refresh()
    const timer = setInterval(() => void refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [visible, ready])

  // A busca é feita no servidor: espera parar de digitar.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim() !== useEmail.getState().search) useEmail.getState().setSearch(query.trim())
    }, 500)
    return () => clearTimeout(timer)
  }, [query])

  const saved = async () => {
    setEditing(null)
    try {
      await useEmail.getState().loadAccounts()
      await useEmail.getState().refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  if (!accounts) return null
  const unread = Object.values(list.unread).reduce((a, b) => a + b, 0)
  const nameOf = (id: string) => {
    const a = accounts.find((x) => x.id === id)
    return a ? a.label || a.email : ''
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="E-mail"
        context={
          updatedAt && !loading ? (
            <span className="text-xs text-ink-muted">
              Atualizado às {shortDate(new Date(updatedAt).toISOString())}
            </span>
          ) : undefined
        }
        actions={
          accounts.length > 0 && (
            <Button
              icon={<RefreshCw size={14} className={loading ? 'animate-spin' : ''} />}
              disabled={loading}
              onClick={() => void useEmail.getState().refresh()}
            >
              Atualizar
            </Button>
          )
        }
      />
      {accounts.length === 0 ? (
        <EmptyState title="Leia todas as suas contas num lugar só">
          <p className="max-w-[52ch] text-[13px] leading-relaxed">
            Funciona com Gmail e com qualquer e-mail que aceite IMAP, como o do seu domínio. O app só lê: não
            marca, não apaga e não envia nada.
          </p>
          <Button
            variant="primary"
            icon={<Plus size={14} />}
            className="mt-2"
            onClick={() => setEditing('new')}
          >
            Adicionar conta
          </Button>
        </EmptyState>
      ) : (
        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="Contas de e-mail"
            className="flex w-[210px] flex-none flex-col gap-0.5 overflow-y-auto border-r border-line p-2.5"
          >
            <AccountRow
              label="Todas as entradas"
              count={unread}
              active={accountId === null}
              onSelect={() => useEmail.getState().choose(null)}
            />
            <div className="px-2.5 pb-1.5 pt-4 text-xs text-ink-muted">Contas</div>
            {accounts.map((a) => (
              <AccountRow
                key={a.id}
                label={a.label || a.email}
                title={a.email}
                tone={accountTone(accounts, a.id)}
                count={list.unread[a.id] ?? 0}
                active={accountId === a.id}
                onSelect={() => useEmail.getState().choose(a.id)}
                onEdit={() => setEditing(a)}
              />
            ))}
            <span className="flex-1" />
            <Button icon={<Plus size={14} />} onClick={() => setEditing('new')}>
              Adicionar conta
            </Button>
          </nav>

          <ResizablePane
            as="section"
            id="email.list"
            side="left"
            label="lista de e-mails"
            defaultSize={340}
            min={260}
            max={560}
            aria-label="Mensagens"
            className="flex h-full flex-col border-r border-line"
          >
            <label className="m-3 flex h-8 flex-none items-center gap-2 rounded-lg border border-line bg-surface-1 px-2.5">
              <Search size={14} className="flex-none text-ink-muted" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Buscar nos e-mails"
                placeholder={accountId ? 'Buscar nesta conta' : 'Buscar em todas as contas'}
                className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-faint"
              />
              {loading && <Loader2 size={13} className="flex-none animate-spin text-ink-muted" />}
            </label>
            {list.errors.map((e) => (
              <p
                key={e.accountId}
                role="alert"
                className="mx-3 mb-2 rounded-lg border border-danger/40 px-3 py-2 text-xs"
              >
                <b className="font-semibold">{nameOf(e.accountId)}</b> {e.message}
              </p>
            ))}
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ul>
                {list.messages.map((m) => (
                  <MessageRow
                    key={messageKey(m)}
                    message={m}
                    tone={accountTone(accounts, m.accountId)}
                    active={selected === messageKey(m)}
                  />
                ))}
              </ul>
              {!loading && list.messages.length === 0 && list.errors.length === 0 && (
                <p className="px-4 py-8 text-center text-[13px] text-ink-muted">
                  {query.trim() ? 'Nenhuma mensagem encontrada.' : 'Caixa de entrada vazia.'}
                </p>
              )}
              {list.more && (
                <div className="p-3 text-center">
                  <Button size="sm" disabled={loading} onClick={() => useEmail.getState().loadMore()}>
                    Mostrar mais antigas
                  </Button>
                </div>
              )}
            </div>
          </ResizablePane>

          <div className="min-w-0 flex-1">
            {message ? (
              <MessageView key={messageKey(message)} message={message} />
            ) : opening ? (
              <div className="flex h-full items-center justify-center gap-2 text-[13px] text-ink-muted">
                <Loader2 size={15} className="animate-spin" /> Abrindo a mensagem…
              </div>
            ) : (
              <EmptyState title={error ?? 'Escolha uma mensagem'} />
            )}
          </div>
        </div>
      )}
      {editing && (
        <AccountDialog
          account={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => void saved()}
        />
      )}
    </div>
  )
}

function AccountRow({
  label,
  title,
  tone,
  count,
  active,
  onSelect,
  onEdit,
}: {
  label: string
  title?: string
  tone?: string
  count: number
  active: boolean
  onSelect: () => void
  onEdit?: () => void
}) {
  return (
    <div
      className={cn('group flex items-center rounded-lg', active ? 'bg-surface-2' : 'hover:bg-surface-2/60')}
    >
      <button
        type="button"
        aria-current={active}
        title={title}
        onClick={onSelect}
        className={cn(
          'flex h-8 min-w-0 flex-1 items-center gap-2.5 px-2.5 text-left text-[13px]',
          active ? 'text-ink' : 'text-ink-muted',
        )}
      >
        {tone ? (
          <span
            aria-hidden="true"
            className="mx-[3px] h-2 w-2 flex-none rounded-full"
            style={{ background: tone }}
          />
        ) : (
          <Inbox size={14} className="flex-none" />
        )}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {count > 0 && (
          <span className="font-mono text-xs" aria-label={`${count} não lidas`}>
            {count > 999 ? '999+' : count}
          </span>
        )}
      </button>
      {onEdit && (
        <IconButton
          label={`Editar ${label}`}
          className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
          onClick={onEdit}
        >
          <Settings2 size={13} />
        </IconButton>
      )}
    </div>
  )
}

function MessageRow({ message: m, tone, active }: { message: EmailHeader; tone: string; active: boolean }) {
  const weight = m.seen ? 'text-ink-muted' : 'font-semibold text-ink'
  return (
    <li>
      <button
        type="button"
        aria-current={active}
        onClick={() => void useEmail.getState().open(m.accountId, m.uid)}
        className={cn(
          'flex w-full flex-col gap-0.5 border-t border-line px-4 py-2.5 text-left',
          active ? 'bg-surface-2' : 'hover:bg-surface-2/50',
        )}
      >
        <span className="flex w-full items-center gap-2">
          <span aria-hidden="true" className="h-2 w-2 flex-none rounded-full" style={{ background: tone }} />
          <span className={cn('min-w-0 flex-1 truncate text-[13px]', weight)}>
            {m.from.name || m.from.address || 'Remetente desconhecido'}
          </span>
          {m.attachments && <AttachmentMark />}
          <span className="flex-none text-xs text-ink-muted">{shortDate(m.date)}</span>
        </span>
        <span className={cn('w-full truncate text-[13px]', weight)}>{m.subject || '(sem assunto)'}</span>
        {!m.seen && <span className="sr-only">Não lida</span>}
      </button>
    </li>
  )
}
