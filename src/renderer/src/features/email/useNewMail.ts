import { useEffect } from 'react'
import type { EmailHeader } from '@shared/email'
import { isNotice } from './email-logic'
import { useEmailPrefs } from './email-prefs'
import { isNew, refreshIfStale, useEmail } from './email-store'

/** Mensagens novas de pessoas, para o Início. Com `active`, confere as contas se já passou um tempo. */
export function useNewMail(active: boolean): EmailHeader[] {
  const messages = useEmail((s) => s.list.messages)
  const opened = useEmail((s) => s.opened)
  const senders = useEmailPrefs((s) => s.senders)
  useEffect(() => {
    if (!active) return
    void (async () => {
      if (!useEmail.getState().accounts) await useEmail.getState().loadAccounts()
      refreshIfStale()
    })().catch(() => undefined) // o problema aparece na tela de E-mail, com o motivo
  }, [active])
  return messages.filter((m) => isNew(m, opened) && !isNotice(m, senders))
}
