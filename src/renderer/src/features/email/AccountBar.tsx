import { useState, type ReactNode } from 'react'
import { Inbox, Loader2, Pencil, Plus, Search } from 'lucide-react'
import type { EmailAccount } from '@shared/email'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { AccountMark } from './AccountMark'
import { useEmail } from './email-store'
import { LookPopover } from './LookPopover'
import { useAccountColors } from './useAccountColor'

export function AccountBar({
  accounts,
  news,
  query,
  onQuery,
  onAdd,
  onEdit,
}: {
  accounts: EmailAccount[]
  /** Mensagens novas de pessoas, por conta. */
  news: Record<string, number>
  query: string
  onQuery: (query: string) => void
  onAdd: () => void
  onEdit: (account: EmailAccount) => void
}) {
  const accountId = useEmail((s) => s.accountId)
  const loading = useEmail((s) => s.loading)
  const colors = useAccountColors()
  const [look, setLook] = useState<{ account: EmailAccount; x: number; y: number } | null>(null)
  const { choose } = useEmail.getState()

  const customize = (account: EmailAccount, from: Element) => {
    const r = from.closest('[data-chip]')!.getBoundingClientRect()
    choose(account.id)
    setLook({ account, x: r.left, y: r.bottom + 6 })
  }

  return (
    <div className="flex h-16 flex-none items-center gap-2 border-b border-line px-5">
      <nav
        aria-label="Contas de e-mail"
        className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto py-2 [scrollbar-width:thin]"
      >
        <Chip
          active={accountId === null}
          count={Object.values(news).reduce((a, b) => a + b, 0)}
          onSelect={() => choose(null)}
          mark={
            <span
              aria-hidden="true"
              className="flex h-[26px] w-[26px] flex-none items-center justify-center rounded-lg bg-surface-3 text-ink-muted"
            >
              <Inbox size={15} />
            </span>
          }
        >
          Todas
        </Chip>
        {accounts.map((a) => (
          <Chip
            key={a.id}
            active={accountId === a.id}
            count={news[a.id] ?? 0}
            color={colors[a.id]}
            title={a.email}
            onSelect={() => choose(a.id)}
            onCustomize={(from) => customize(a, from)}
            mark={<AccountMark account={a} size="md" />}
          >
            {a.label || a.email}
          </Chip>
        ))}
        <Button variant="ghost" icon={<Plus size={14} />} aria-label="Adicionar conta" onClick={onAdd}>
          Conta
        </Button>
      </nav>
      <label className="flex h-8 w-[280px] flex-none items-center gap-2 rounded-lg border border-line bg-surface-1 px-2.5 max-[1100px]:w-[200px]">
        <Search size={14} className="flex-none text-ink-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          aria-label="Buscar nos e-mails"
          placeholder="Buscar nas mensagens"
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-faint"
        />
        {loading && <Loader2 size={13} className="flex-none animate-spin text-ink-muted" />}
      </label>
      {look && (
        <LookPopover
          account={look.account}
          x={look.x}
          y={look.y}
          onClose={() => setLook(null)}
          onServer={() => {
            setLook(null)
            onEdit(look.account)
          }}
        />
      )}
    </div>
  )
}

function Chip({
  active,
  count,
  color,
  title,
  mark,
  children,
  onSelect,
  onCustomize,
}: {
  active: boolean
  count: number
  color?: string
  title?: string
  mark: ReactNode
  children: string
  onSelect: () => void
  onCustomize?: (from: Element) => void
}) {
  return (
    <span
      data-chip
      onContextMenu={(e) => {
        if (!onCustomize) return
        e.preventDefault()
        onCustomize(e.currentTarget)
      }}
      style={
        active
          ? {
              borderColor: color
                ? `color-mix(in srgb, ${color} 75%, rgb(var(--ink)))`
                : 'rgb(var(--ink-faint))',
            }
          : undefined
      }
      className={cn(
        'inline-flex h-10 flex-none items-center rounded-xl border',
        active ? 'bg-surface-1' : 'border-line hover:bg-surface-2/60',
      )}
    >
      <button
        type="button"
        aria-current={active}
        title={title}
        onClick={onSelect}
        className={cn(
          'inline-flex h-full items-center gap-2 rounded-xl pl-1.5 text-[13px] font-medium',
          active && onCustomize ? 'pr-1.5' : 'pr-3',
        )}
      >
        {mark}
        <span className="max-w-[180px] truncate">{children}</span>
        {count > 0 && (
          <span
            aria-label={count === 1 ? '1 nova' : `${count} novas`}
            style={color ? { background: color } : undefined}
            className={cn(
              'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-semibold',
              color ? 'text-white' : 'bg-ink-muted text-bg',
            )}
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>
      {active && onCustomize && (
        <button
          type="button"
          aria-label={`Personalizar ${children}`}
          title="Ícone, cor e servidor"
          onClick={(e) => onCustomize(e.currentTarget)}
          className="flex h-full w-8 items-center justify-center rounded-r-xl text-ink-muted hover:text-ink"
        >
          <Pencil size={13} />
        </button>
      )}
    </span>
  )
}
