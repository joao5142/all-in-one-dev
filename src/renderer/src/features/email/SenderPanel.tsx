import { useEffect, useState } from 'react'
import { Bot, UserRound } from 'lucide-react'
import type { EmailMessage, EmailPast } from '@shared/email'
import { STATE_LABEL, proposalState } from '@shared/proposals'
import { useTasks } from '@/features/focus'
import { relativeDay } from '@/features/plan'
import { useProposals } from '@/features/proposals'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { initials } from '@/lib/initials'
import { localDay } from '@/lib/time'
import { shortDate } from './email-dates'
import { proposalOf, senderName } from './email-logic'
import { tintStyle } from './account-look'
import { useEmail } from './email-store'
import { moveSender } from './MessageList'
import { useAccountColor } from './useAccountColor'

/** Quem escreveu e o que o app já sabe dela: proposta, atividade criada desta mensagem e conversas antigas. */
export function SenderPanel({ message, notice }: { message: EmailMessage; notice: boolean }) {
  const color = useAccountColor(message.accountId)
  const proposals = useProposals((s) => s.proposals)
  const task = useTasks((s) =>
    s.tasks.find((t) => !t.done && t.mail?.accountId === message.accountId && t.mail.uid === message.uid),
  )
  const [past, setPast] = useState<EmailPast[] | 'error' | null>(null)
  const { accountId, uid } = message
  const { address } = message.from
  const name = senderName(message.from)
  const proposal = notice ? null : proposalOf(message.from, proposals)

  useEffect(() => {
    if (!useProposals.getState().loaded) void useProposals.getState().load()
  }, [])

  useEffect(() => {
    let current = true
    void api.email.history(accountId, address).then(
      (list) => current && setPast(list.filter((p) => p.uid !== uid).slice(0, 5)),
      () => current && setPast('error'),
    )
    return () => {
      current = false
    }
  }, [accountId, address, uid])

  return (
    <aside
      aria-label="Sobre o remetente"
      className="hidden w-64 flex-none flex-col gap-7 overflow-y-auto border-l border-line px-5 py-6 text-[13px] min-[1240px]:flex"
    >
      <div className="flex flex-col gap-2.5">
        <span
          aria-hidden="true"
          style={tintStyle(color)}
          className="flex h-12 w-12 items-center justify-center rounded-full text-base font-semibold"
        >
          {initials(name)}
        </span>
        <div>
          <div className="text-[15px] font-semibold [overflow-wrap:anywhere]">{name}</div>
          <div className="select-text text-xs text-ink-muted [overflow-wrap:anywhere]">{address}</div>
        </div>
      </div>

      {(proposal || task) && (
        <section>
          <h3 className="pb-2 text-xs font-semibold text-ink-muted">No app</h3>
          <div className="flex flex-col gap-2">
            {proposal && (
              <AppCard
                kind="Proposta"
                title={proposal.title || proposal.number}
                state={STATE_LABEL[proposalState(proposal)]}
                onClick={() => {
                  useProposals.getState().select(proposal.id)
                  useNav.getState().go('proposals')
                }}
              />
            )}
            {task && (
              <AppCard
                kind="Atividade desta mensagem"
                title={task.text}
                state={task.day ? `Para ${relativeDay(task.day, localDay())}` : 'Sem dia ainda'}
                onClick={() => useNav.getState().go('plan')}
              />
            )}
          </div>
        </section>
      )}

      <section>
        <h3 className="pb-1 text-xs font-semibold text-ink-muted">
          {notice ? 'Avisos anteriores' : 'Conversas anteriores'}
        </h3>
        {past === null ? (
          <p className="py-1 text-ink-muted">Procurando…</p>
        ) : past === 'error' ? (
          <p className="py-1 text-ink-muted">Não deu para procurar agora.</p>
        ) : past.length === 0 ? (
          <p className="py-1 text-ink-muted">Nenhuma outra mensagem deste endereço na caixa de entrada.</p>
        ) : (
          <ul>
            {past.map((p) => (
              <li key={p.uid} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => void useEmail.getState().open(accountId, p.uid)}
                  className="group w-full py-2 text-left"
                >
                  <span className="block group-hover:underline [overflow-wrap:anywhere]">
                    {p.subject || '(sem assunto)'}
                  </span>
                  <span className="text-xs text-ink-muted">{shortDate(p.date)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {address && (
        <div className="-ml-2">
          <Button
            size="sm"
            variant="ghost"
            icon={notice ? <UserRound size={13} /> : <Bot size={13} />}
            onClick={() => moveSender(message.from, notice ? 'person' : 'notice')}
          >
            {notice ? 'Mostrar em Pessoas' : 'Mostrar como aviso'}
          </Button>
        </div>
      )}
    </aside>
  )
}

function AppCard({
  kind,
  title,
  state,
  onClick,
}: {
  kind: string
  title: string
  state: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-col rounded-[10px] border border-line bg-surface-1 p-3 text-left hover:border-ink-faint"
    >
      <span className="text-xs text-ink-muted">{kind}</span>
      <span className="font-medium [overflow-wrap:anywhere]">{title}</span>
      <span className="text-xs text-ink-muted">{state}</span>
    </button>
  )
}
