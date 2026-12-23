import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { LibraryArea } from '@shared/library'
import { persistStorage } from '@/lib/persist-storage'
import type { ToolId } from './tools'

/** Pedido para abrir um arquivo da biblioteca na ferramenta dona da área. */
export interface OpenRequest {
  area: LibraryArea
  path: string
  /** Muda a cada pedido para a ferramenta reagir mesmo ao mesmo arquivo. */
  nonce: number
}

/** Conteúdo enviado de uma ferramenta para outra ("Enviar para"). */
export interface Transfer {
  to: ToolId
  content: string
  name?: string
  /** Para Diagramas: 'sql' | 'dbml'. Para Código: id da linguagem. */
  format?: string
  nonce: number
}

/** Pedido para abrir uma mensagem na ferramenta E-mail (ex.: a atividade que nasceu dela). */
export interface MailRequest {
  accountId: string
  uid: number
  nonce: number
}

export interface RecentItem {
  area: LibraryArea
  path: string
  openedAt: number
}

interface NavState {
  tool: ToolId
  paletteOpen: boolean
  openRequest: OpenRequest | null
  transfer: Transfer | null
  mail: MailRequest | null
  recents: RecentItem[]
  go: (tool: ToolId) => void
  setPalette: (open: boolean) => void
  openFile: (area: LibraryArea, path: string) => void
  send: (transfer: Omit<Transfer, 'nonce'>) => void
  consumeTransfer: () => void
  openMail: (accountId: string, uid: number) => void
  touchRecent: (area: LibraryArea, path: string) => void
  renameRecent: (area: LibraryArea, from: string, to: string) => void
}

const AREA_TOOL: Record<LibraryArea, ToolId> = {
  notas: 'notes',
  codigo: 'code',
  diagramas: 'diagrams',
  xml: 'xml',
  wiki: 'wiki',
  docs: 'docs',
  http: 'http',
  sql: 'sql',
}

export const useNav = create<NavState>()(
  persist(
    (set, get) => ({
      tool: 'home',
      paletteOpen: false,
      openRequest: null,
      transfer: null,
      mail: null,
      recents: [],
      go: (tool) => set({ tool, paletteOpen: false }),
      setPalette: (open) => set({ paletteOpen: open }),
      openFile: (area, path) =>
        set({ tool: AREA_TOOL[area], paletteOpen: false, openRequest: { area, path, nonce: Date.now() } }),
      send: (transfer) => set({ tool: transfer.to, transfer: { ...transfer, nonce: Date.now() } }),
      consumeTransfer: () => set({ transfer: null }),
      openMail: (accountId, uid) =>
        set({ tool: 'email', paletteOpen: false, mail: { accountId, uid, nonce: Date.now() } }),
      touchRecent: (area, path) => {
        const rest = get().recents.filter((r) => !(r.area === area && r.path === path))
        set({ recents: [{ area, path, openedAt: Date.now() }, ...rest].slice(0, 12) })
      },
      renameRecent: (area, from, to) =>
        set({
          recents: get().recents.map((r) =>
            r.area === area && (r.path === from || r.path.startsWith(from + '/'))
              ? { ...r, path: to + r.path.slice(from.length) }
              : r,
          ),
        }),
    }),
    {
      name: 'navigation',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ tool: s.tool, recents: s.recents }),
    },
  ),
)
