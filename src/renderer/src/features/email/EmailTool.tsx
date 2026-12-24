import { useEffect, useState } from 'react'
import { Loader2, Plus, RefreshCw } from 'lucide-react'
import { messageKey, type EmailAccount } from '@shared/email'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { AccountBar } from './AccountBar'
import { AccountDialog } from './AccountDialog'
import { shortDate } from './email-dates'
import { isNotice } from './email-logic'
import { useEmailPrefs } from './email-prefs'
import { isNew, refreshIfStale, useEmail } from './email-store'
import { MessageList } from './MessageList'
import { MessageView } from './MessageView'
import { SenderPanel } from './SenderPanel'

const POLL_MS = 5 * 60_000

export function EmailTool() {
  const visible = useNav((s) => s.tool === 'email')
  const mail = useNav((s) => s.mail)
  const { accounts, accountId, list, loading, updatedAt, opened, message, opening, error } = useEmail()
  const senders = useEmailPrefs((s) => s.senders)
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
    refreshIfStale()
    const timer = setInterval(() => void useEmail.getState().refresh(), POLL_MS)
    return () => clearInterval(timer)
  }, [visible, ready])

  // A busca é feita no servidor: espera parar de digitar.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim() !== useEmail.getState().search) useEmail.getState().setSearch(query.trim())
    }, 500)
    return () => clearTimeout(timer)
  }, [query])

  // Outra ferramenta pediu uma mensagem (ex.: a atividade que nasceu dela).
  useEffect(() => {
    if (!mail) return
    const { choose, open } = useEmail.getState()
    choose(null)
    void open(mail.accountId, mail.uid)
  }, [mail])

  const saved = async () => {
    setEditing(null)
    try {
      await useEmail.getState().loadAccounts()
      await useEmail.getState().refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  // Lendo a lista de contas: a tela já tem o tamanho certo, sem parecer que não há nada.
  if (!accounts)
    return (
      <div className="flex h-full min-h-0 flex-col">
        <PageHeader title="E-mail" />
      </div>
    )
  const waiting = list.messages.length === 0 && (loading || (!updatedAt && list.errors.length === 0))
  const people = list.messages.filter((m) => !isNotice(m, senders))
  const news: Record<string, number> = {}
  for (const m of people) if (isNew(m, opened)) news[m.accountId] = (news[m.accountId] ?? 0) + 1
  const here = (m: { accountId: string }) => !accountId || m.accountId === accountId
  // A mensagem aberta não traz os cabeçalhos: vale o que a lista sabe de quem mandou.
  const known = message && list.messages.find((m) => m.from.address === message.from.address)
  const notice = !!message && isNotice(known ?? { from: message.from, automatic: false }, senders)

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
        <>
          <AccountBar
            accounts={accounts}
            news={news}
            query={query}
            onQuery={setQuery}
            onAdd={() => setEditing('new')}
            onEdit={setEditing}
          />
          <div className="flex min-h-0 flex-1">
            <ResizablePane
              as="section"
              id="email.people"
              side="left"
              label="lista de e-mails"
              defaultSize={400}
              min={280}
              max={560}
              aria-label="Mensagens"
              className="flex h-full flex-col border-r border-line"
            >
              <MessageList
                accounts={accounts}
                people={people.filter(here)}
                notices={list.messages.filter((m) => here(m) && isNotice(m, senders))}
                searching={!!query.trim()}
                waiting={waiting}
                more={accountId ? list.more.includes(accountId) : list.more.length > 0}
              />
            </ResizablePane>
            <div className="min-w-0 flex-1">
              {message ? (
                <MessageView
                  key={messageKey(message)}
                  message={message}
                  account={accounts.find((a) => a.id === message.accountId)}
                  notice={notice}
                />
              ) : opening ? (
                <div className="flex h-full items-center justify-center gap-2 text-[13px] text-ink-muted">
                  <Loader2 size={15} className="animate-spin" /> Abrindo a mensagem…
                </div>
              ) : (
                !waiting && <EmptyState title={error ?? 'Escolha uma mensagem'} />
              )}
            </div>
            {opening && <div className="hidden w-64 flex-none border-l border-line min-[1240px]:block" />}
            {message && (
              <SenderPanel
                key={`${message.accountId}:${message.from.address}`}
                message={message}
                notice={notice}
              />
            )}
          </div>
        </>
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
