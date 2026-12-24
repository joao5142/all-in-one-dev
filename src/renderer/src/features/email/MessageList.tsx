import { useState, type ReactNode } from 'react'
import { Bot, ChevronDown, Paperclip, UserRound } from 'lucide-react'
import { messageKey, type EmailAccount, type EmailHeader } from '@shared/email'
import { Button } from '@/components/ui/Button'
import { openContextMenu } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { initials } from '@/lib/initials'
import { toast } from '@/lib/toast'
import { AccountMark } from './AccountMark'
import { shortDate } from './email-dates'
import { byDay, bySender, noticeSummary, senderName, type NoticeSender, type SenderKind } from './email-logic' // prettier-ignore
import { tintStyle } from './account-look'
import { useEmailPrefs } from './email-prefs'
import { isNew, useEmail } from './email-store'
import { useAccountColor } from './useAccountColor'

/** Muda o remetente de lado, com um Desfazer. */
// eslint-disable-next-line react-refresh/only-export-components
export function moveSender(from: EmailHeader['from'], kind: SenderKind): void {
  const { setSender } = useEmailPrefs.getState()
  setSender(from.address, kind)
  toast.action(
    `${senderName(from)} agora fica em ${kind === 'person' ? 'Pessoas' : 'avisos'}`,
    'Desfazer',
    () => setSender(from.address, kind === 'person' ? 'notice' : 'person'),
  )
}

export function MessageList({
  accounts,
  people,
  notices,
  searching,
  waiting,
  more,
}: {
  accounts: EmailAccount[]
  people: EmailHeader[]
  notices: EmailHeader[]
  searching: boolean
  /** Primeira busca ainda em andamento: não dá para dizer que está vazio. */
  waiting: boolean
  more: boolean
}) {
  const loading = useEmail((s) => s.loading)
  const opened = useEmail((s) => s.opened)
  const errors = useEmail((s) => s.list.errors)
  const accountId = useEmail((s) => s.accountId)
  const [showNotices, setShowNotices] = useState(false)
  const news = people.filter((m) => isNew(m, opened)).length
  const senders = bySender(notices)
  // Numa busca, o resultado pode estar nos avisos: eles aparecem abertos.
  const expanded = showNotices || (searching && notices.length > 0)
  const byId = (id: string) => accounts.find((a) => a.id === id)

  return (
    <>
      <div className="flex flex-none items-baseline gap-2 px-5 pb-1 pt-4">
        <h2 className="text-[15px] font-semibold">Pessoas</h2>
        <span className="text-xs text-ink-muted">
          {waiting
            ? ''
            : searching
              ? `${people.length} ${people.length === 1 ? 'encontrada' : 'encontradas'}`
              : news
                ? `${news} ${news === 1 ? 'nova' : 'novas'}`
                : people.length
                  ? 'tudo lido'
                  : ''}
        </span>
      </div>
      {errors
        .filter((e) => !accountId || !e.accountId || e.accountId === accountId)
        .map((e) => {
          const account = byId(e.accountId)
          return (
            <p
              key={e.accountId}
              role="alert"
              className="mx-5 mb-2 mt-1 rounded-lg border border-danger/40 px-3 py-2 text-xs"
            >
              {account && <b className="font-semibold">{account.label || account.email}: </b>}
              {e.message}
            </p>
          )
        })}
      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {byDay(people).map(([title, messages]) => (
          <section key={title} aria-label={title}>
            <h3 className="px-5 pb-1 pt-3 text-xs font-semibold text-ink-muted">{title}</h3>
            <ul className="px-2">
              {messages.map((m) => (
                <PersonRow key={messageKey(m)} message={m} account={byId(m.accountId)} />
              ))}
            </ul>
          </section>
        ))}
        {waiting && <LoadingRows accounts={accountId ? 1 : accounts.length} />}
        {!waiting && !loading && people.length === 0 && errors.length === 0 && (
          <p className="px-5 py-6 text-[13px] text-ink-muted">
            {searching
              ? 'Nenhuma mensagem de pessoas com esse texto.'
              : notices.length
                ? 'Nenhuma pessoa escreveu. Só há avisos.'
                : 'Caixa de entrada vazia.'}
          </p>
        )}
        {notices.length > 0 && (
          <section aria-label="Avisos" className="mx-5 mt-3 border-t border-line pt-2">
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setShowNotices(!expanded)}
              className="flex min-h-10 w-full items-center gap-3 text-left text-[13px] text-ink-muted hover:text-ink"
            >
              <Bot size={18} className="flex-none" />
              <span className="min-w-0 flex-1 truncate">
                <b className="font-semibold text-ink">
                  {notices.length} {notices.length === 1 ? 'aviso' : 'avisos'}
                </b>{' '}
                {noticeSummary(senders)}
              </span>
              <ChevronDown
                size={14}
                className={cn('flex-none transition-transform', expanded && 'rotate-180')}
              />
            </button>
            {expanded && (
              <ul>
                {senders.map((s) => (
                  <SenderRow key={s.address} sender={s} accounts={accounts} />
                ))}
              </ul>
            )}
          </section>
        )}
        {more && (
          <div className="px-5 pt-4">
            <Button size="sm" disabled={loading} onClick={() => useEmail.getState().loadMore()}>
              Mostrar mais antigas
            </Button>
          </div>
        )}
      </div>
    </>
  )
}

/** Lugar das mensagens enquanto a primeira busca não volta (o servidor pode levar alguns segundos). */
function LoadingRows({ accounts }: { accounts: number }) {
  return (
    <div role="status" className="px-2 pt-2">
      <p className="px-3 pb-2 text-[13px] text-ink-muted">
        {accounts > 1 ? `Buscando as mensagens das ${accounts} contas…` : 'Buscando as mensagens…'}
      </p>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        {[62, 48, 70, 55, 66, 44].map((width, i) => (
          <div key={i} className="flex gap-3 px-3 py-2.5" style={{ opacity: 1 - i * 0.14 }}>
            <span className="h-9 w-9 flex-none rounded-full bg-surface-2" />
            <span className="flex flex-1 flex-col gap-2 pt-1">
              <span className="h-2.5 rounded-full bg-surface-3" style={{ width: `${width - 20}%` }} />
              <span className="h-2.5 rounded-full bg-surface-2" style={{ width: `${width + 18}%` }} />
              <span className="h-2.5 rounded-full bg-surface-2" style={{ width: `${width}%` }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

function useRow(m: EmailHeader) {
  const active = useEmail((s) => s.selected === messageKey(m))
  const fresh = useEmail((s) => isNew(m, s.opened))
  return { active, fresh, open: () => void useEmail.getState().open(m.accountId, m.uid) }
}

function PersonRow({ message: m, account }: { message: EmailHeader; account: EmailAccount | undefined }) {
  const { active, fresh, open } = useRow(m)
  const color = useAccountColor(m.accountId)
  const name = senderName(m.from)
  return (
    <li>
      <button
        type="button"
        aria-current={active}
        onClick={open}
        onContextMenu={(e) =>
          openContextMenu(e, [
            {
              label: 'Mostrar como aviso',
              icon: <Bot size={14} />,
              onSelect: () => moveSender(m.from, 'notice'),
            },
          ])
        }
        className={cn(
          'flex w-full gap-3 rounded-[10px] px-3 py-2.5 text-left text-[13px]',
          active ? 'bg-surface-2' : 'hover:bg-surface-2/50',
        )}
      >
        <span
          aria-hidden="true"
          style={tintStyle(color)}
          className="relative flex h-9 w-9 flex-none items-center justify-center rounded-full text-xs font-semibold"
        >
          {initials(name)}
          {account && (
            <AccountMark
              account={account}
              size="xs"
              className="absolute -bottom-[7px] -right-[7px] shadow-[0_0_0_2px_rgb(var(--bg))]"
            />
          )}
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="flex items-baseline gap-2">
            <span className={cn('min-w-0 flex-1 truncate', fresh && 'font-semibold')}>{name}</span>
            {m.attachments && <Clip />}
            <span className="flex-none text-xs text-ink-muted">{shortDate(m.date)}</span>
          </span>
          <span className={cn('truncate', fresh && 'font-semibold')}>{m.subject || '(sem assunto)'}</span>
          {m.snippet && <span className="truncate text-ink-muted">{m.snippet}</span>}
          {fresh && <span className="sr-only">Nova</span>}
        </span>
      </button>
    </li>
  )
}

/** Um remetente de avisos: com uma mensagem, abre direto; com várias, mostra todas embaixo. */
function SenderRow({ sender, accounts }: { sender: NoticeSender; accounts: EmailAccount[] }) {
  const [expanded, setExpanded] = useState(false)
  const last = sender.messages[0]!
  const { active, open } = useRow(last)
  const account = accounts.find((a) => a.id === last.accountId)
  const many = sender.messages.length > 1
  const menu = (e: React.MouseEvent) =>
    openContextMenu(e, [
      {
        label: 'Mostrar em Pessoas',
        icon: <UserRound size={14} />,
        onSelect: () => moveSender(last.from, 'person'),
      },
    ])
  return (
    <li className="border-t border-line" onContextMenu={menu}>
      <Row
        active={!many && active}
        expanded={many ? expanded : undefined}
        onClick={many ? () => setExpanded(!expanded) : open}
        mark={account && <AccountMark account={account} size="xs" />}
        end={
          many ? <span className="font-mono text-xs">{sender.messages.length}</span> : shortDate(last.date)
        }
      >
        <span className="font-medium text-ink">{sender.name}</span> {last.subject}
      </Row>
      {many && expanded && (
        <ul className="pb-2 pl-7">
          {sender.messages.map((m) => (
            <NoticeRow key={messageKey(m)} message={m} />
          ))}
        </ul>
      )}
    </li>
  )
}

function NoticeRow({ message: m }: { message: EmailHeader }) {
  const { active, fresh, open } = useRow(m)
  return (
    <li>
      <Row active={active} onClick={open} end={shortDate(m.date)}>
        <span className={fresh ? 'font-medium text-ink' : ''}>{m.subject || '(sem assunto)'}</span>
      </Row>
    </li>
  )
}

function Row({
  active,
  expanded,
  mark,
  end,
  children,
  onClick,
}: {
  active: boolean
  expanded?: boolean
  mark?: ReactNode
  end: ReactNode
  children: ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-current={active}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn(
        '-mx-2 flex min-h-10 w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 text-left text-[13px] text-ink-muted',
        active ? 'bg-surface-2' : 'hover:bg-surface-2/50',
      )}
    >
      {mark}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <span className="flex-none text-xs">{end}</span>
    </button>
  )
}

function Clip() {
  return <Paperclip size={12} aria-label="Com anexo" className="flex-none self-center text-ink-muted" />
}
