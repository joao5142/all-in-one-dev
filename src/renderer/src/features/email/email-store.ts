import { create } from 'zustand'
import { EMAIL_PAGE, messageKey, type EmailAccount, type EmailList, type EmailMessage } from '@shared/email'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'

const EMPTY: EmailList = { messages: [], errors: [], unread: {}, more: false }

interface EmailState {
  accounts: EmailAccount[] | null
  /** Conta escolhida; `null` mostra todas juntas. */
  accountId: string | null
  search: string
  list: EmailList
  limit: number
  loading: boolean
  updatedAt: number | null
  selected: string | null
  message: EmailMessage | null
  opening: boolean
  error: string | null
  loadAccounts: () => Promise<void>
  choose: (accountId: string | null) => void
  setSearch: (search: string) => void
  refresh: () => Promise<void>
  loadMore: () => void
  open: (accountId: string, uid: number) => Promise<void>
}

let listRequest = 0
let openRequest = 0

/** Estado do e-mail. De propósito, nada disto é gravado no disco. */
export const useEmail = create<EmailState>()((set, get) => ({
  accounts: null,
  accountId: null,
  search: '',
  list: EMPTY,
  limit: EMAIL_PAGE,
  loading: false,
  updatedAt: null,
  selected: null,
  message: null,
  opening: false,
  error: null,

  loadAccounts: async () => {
    const accounts = await api.email.accounts()
    const known = accounts.some((a) => a.id === get().accountId)
    set({ accounts, accountId: known ? get().accountId : null })
    if (!accounts.length) set({ list: EMPTY, selected: null, message: null })
  },
  choose: (accountId) => {
    set({ accountId, limit: EMAIL_PAGE, list: { ...EMPTY, unread: get().list.unread } })
    void get().refresh()
  },
  setSearch: (search) => {
    set({ search, limit: EMAIL_PAGE })
    void get().refresh()
  },
  loadMore: () => {
    set({ limit: get().limit + EMAIL_PAGE })
    void get().refresh()
  },
  refresh: async () => {
    if (!get().accounts?.length) return
    const request = ++listRequest
    set({ loading: true })
    const { accountId, limit, search } = get()
    try {
      const list = await api.email.list({ limit, search, ...(accountId ? { accountId } : {}) })
      if (request !== listRequest) return
      set({
        list: { ...list, unread: { ...get().list.unread, ...list.unread } },
        updatedAt: Date.now(),
        loading: false,
      })
    } catch (err) {
      if (request === listRequest)
        set({
          loading: false,
          list: { ...EMPTY, errors: [{ accountId: accountId ?? '', message: errorMessage(err) }] },
        })
    }
  },
  open: async (accountId, uid) => {
    const request = ++openRequest
    set({ selected: messageKey({ accountId, uid }), message: null, opening: true, error: null })
    try {
      const message = await api.email.read(accountId, uid)
      if (request === openRequest) set({ message, opening: false })
    } catch (err) {
      if (request === openRequest) set({ opening: false, error: errorMessage(err) })
    }
  },
}))

const TONES = [
  'var(--accent)',
  'var(--hue-notes)',
  'var(--hue-proposals)',
  'var(--hue-http)',
  'var(--hue-sql)',
]

/** Cor da conta: a mesma em toda a tela, pela ordem em que ela foi adicionada. */
export function accountTone(accounts: EmailAccount[] | null, id: string): string {
  const index = Math.max(0, accounts?.findIndex((a) => a.id === id) ?? 0)
  return `rgb(${TONES[index % TONES.length]})`
}
