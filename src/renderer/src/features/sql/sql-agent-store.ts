import { create } from 'zustand'
import type { SqlAgentStatus } from '@shared/sql'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { applyEvent, endsReply, newMessage, toTurns, updateLast, type ChatMessage } from '@/lib/chat'

interface SqlAgentState {
  status: SqlAgentStatus | null
  /** Conversa por conexão. Só na memória: com dados do banco, nada é gravado em disco. */
  chats: Record<string, ChatMessage[]>
  /** Conexão cuja conversa está recebendo resposta. */
  busy: string | null
  loadStatus: () => Promise<void>
  send: (connId: string, database: string, text: string, editorSql: string) => Promise<void>
  stop: () => void
  clear: (connId: string) => void
}

/**
 * Agente SQL: separado do assistente pessoal, só enxerga a conexão aberta,
 * só lê, e as colunas sensíveis chegam a ele como "•••".
 */
export const useSqlAgent = create<SqlAgentState>((set, get) => ({
  status: null,
  chats: {},
  busy: null,
  loadStatus: async () => {
    try {
      set({ status: await api.sql.agentStatus() })
    } catch {
      set({ status: null })
    }
  },
  send: async (connId, database, text, editorSql) => {
    const clean = text.trim()
    if (!clean || get().busy) return
    const list = [...(get().chats[connId] ?? []), newMessage('user', clean), newMessage('assistant', '')]
    set({ chats: { ...get().chats, [connId]: list }, busy: connId })
    const turns = toTurns(list.slice(0, -1))
    try {
      await api.sql.agentSend(connId, connId, database, turns, editorSql)
    } catch (err) {
      set({
        busy: null,
        chats: {
          ...get().chats,
          [connId]: updateLast(get().chats[connId] ?? [], (m) => ({ ...m, error: errorMessage(err) })),
        },
      })
    }
  },
  stop: () => {
    const busy = get().busy
    if (busy) void api.sql.agentStop(busy)
  },
  clear: (connId) => {
    const chats = { ...get().chats }
    delete chats[connId]
    set({ chats })
  },
}))

// O id da conversa é o id da conexão: uma conversa por conexão.
api.sql.onAgentEvent(({ chatId, event }) => {
  const { chats } = useSqlAgent.getState()
  useSqlAgent.setState({
    ...(endsReply(event) ? { busy: null } : {}),
    chats: { ...chats, [chatId]: updateLast(chats[chatId] ?? [], (m) => applyEvent(m, event)) },
  })
})
