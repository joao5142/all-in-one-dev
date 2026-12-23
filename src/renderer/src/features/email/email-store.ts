import { create } from 'zustand'
import { EMAIL_PAGE, messageKey, type EmailAccount, type EmailHeader, type EmailList, type EmailMessage } from '@shared/email' // prettier-ignore
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'

const EMPTY: EmailList = { messages: [], errors: [], unread: {}, more: [] }

interface EmailState {
  accounts: EmailAccount[] | null
  /** Conta escolhida; `null` mostra todas juntas. As outras continuam carregadas, então trocar é na hora. */
  accountId: string | null
  search: string
  list: EmailList
  limit: number
  loading: boolean
  updatedAt: number | null
  selected: string | null
  message: EmailMessage | null
  opening: boolean
  /** Abertas aqui desde que o app abriu: deixam de aparecer como novas (o servidor não é avisado). */
  opened: ReadonlySet<string>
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
  opened: new Set(),
  error: null,

  loadAccounts: async () => {
    const accounts = await api.email.accounts()
    const known = accounts.some((a) => a.id === get().accountId)
    set({ accounts, accountId: known ? get().accountId : null })
    if (!accounts.length) set({ list: EMPTY, selected: null, message: null })
  },
  choose: (accountId) => {
    const elsewhere = accountId !== null && !get().selected?.startsWith(`${accountId}:`)
    if (elsewhere) openRequest++ // o que estava abrindo é de outra conta
    set({ accountId, ...(elsewhere ? { selected: null, message: null, opening: false, error: null } : {}) })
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
    const { limit, search } = get()
    try {
      const list = await api.email.list({ limit, search })
      if (request !== listRequest) return
      set({ list, updatedAt: Date.now(), loading: false })
    } catch (err) {
      if (request === listRequest)
        set({
          loading: false,
          list: { ...EMPTY, errors: [{ accountId: '', message: errorMessage(err) }] },
        })
    }
  },
  open: async (accountId, uid) => {
    const request = ++openRequest
    const key = messageKey({ accountId, uid })
    set({
      selected: key,
      message: null,
      opening: true,
      error: null,
      opened: new Set(get().opened).add(key),
    })
    try {
      const message = await api.email.read(accountId, uid)
      if (request === openRequest) set({ message, opening: false })
    } catch (err) {
      if (request === openRequest) set({ opening: false, error: errorMessage(err) })
    }
  },
}))

export const isNew = (m: EmailHeader, opened: ReadonlySet<string>): boolean =>
  !m.seen && !opened.has(messageKey(m))

const STALE_MS = 2 * 60_000

/** Busca se já passou um tempo desde a última vez. */
export function refreshIfStale(): void {
  const { updatedAt, loading, refresh } = useEmail.getState()
  if (!loading && (!updatedAt || Date.now() - updatedAt > STALE_MS)) void refresh()
}
