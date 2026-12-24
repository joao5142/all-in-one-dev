import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AssistantSettings, AssistantStatus } from '@shared/assistant'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { uid } from '@/lib/id'
import {
  applyEvent,
  endsReply,
  newMessage,
  toTurns,
  updateLast,
  type ChatMessage,
  type ProposalCardState,
} from '@/lib/chat'
import { applyLocal } from './proposal-actions'
import { persistStorage } from '@/lib/persist-storage'

export type { ChatMessage } from '@/lib/chat'

export interface Chat {
  id: string
  title: string
  messages: ChatMessage[]
  updatedAt: number
}

interface AssistantState {
  status: AssistantStatus | null
  chats: Chat[]
  currentId: string | null
  /** Conversa que está recebendo resposta agora. */
  busyId: string | null
  /** Modelos já escolhidos (os mais recentes primeiro), para o menu do cabeçalho. */
  recentModels: string[]
  /** O aviso do filtro de dados do OpenRouter foi dispensado: não volta. */
  filterNoticeOff: boolean
  dismissFilterNotice: () => void
  loadStatus: () => Promise<void>
  saveSettings: (
    input: Partial<Pick<AssistantSettings, 'model' | 'deny' | 'claudeCode' | 'gitIdentities'>>,
  ) => Promise<void>
  addReadFolder: () => Promise<void>
  removeReadFolder: (name: string) => Promise<void>
  openEnvFile: () => Promise<void>
  /** Texto na caixa de pergunta (outras telas podem deixar uma pergunta pronta). */
  draft: string
  setDraft: (text: string) => void
  newChat: () => void
  openChat: (id: string) => void
  removeChat: (id: string) => void
  send: (text: string) => Promise<void>
  /** Manda de novo a última pergunta da conversa aberta (depois de um erro, por exemplo). */
  retry: () => Promise<void>
  /** Tira a última pergunta e a resposta e devolve a pergunta para a caixa, para editar. */
  editLast: () => void
  stop: () => void
  /** Clique no botão do cartão: o app executa a alteração proposta. */
  applyProposal: (chatId: string, proposalId: string) => Promise<void>
  undoProposal: (chatId: string, proposalId: string) => Promise<void>
  cancelProposal: (chatId: string, proposalId: string) => void
  /** Responde uma pergunta com opções (o botão manda a opção como mensagem). */
  answer: (chatId: string, option: string) => Promise<void>
}

/** Como desfazer o que foi aplicado nesta sessão (some ao reiniciar o app). */
const localUndo = new Map<string, () => string>()

const MAX_CHATS = 40

/** Muda um cartão de proposta, em qualquer mensagem da conversa. */
const updateProposal = (
  chats: Chat[],
  chatId: string,
  proposalId: string,
  change: (p: ProposalCardState) => ProposalCardState,
): Chat[] =>
  chats.map((c) =>
    c.id !== chatId
      ? c
      : {
          ...c,
          messages: c.messages.map((m) =>
            m.proposals?.some((p) => p.id === proposalId)
              ? { ...m, proposals: m.proposals.map((p) => (p.id === proposalId ? change(p) : p)) }
              : m,
          ),
        },
  )

const findProposal = (chats: Chat[], chatId: string, proposalId: string): ProposalCardState | undefined =>
  chats
    .find((c) => c.id === chatId)
    ?.messages.flatMap((m) => m.proposals ?? [])
    .find((p) => p.id === proposalId)

const updateChat = (chats: Chat[], id: string, change: (chat: Chat) => Chat): Chat[] =>
  chats.map((c) => (c.id === id ? change(c) : c))

/** Muda a última mensagem (a resposta em andamento) de uma conversa. */
const updateReply = (chats: Chat[], id: string, change: (m: ChatMessage) => ChatMessage): Chat[] =>
  updateChat(chats, id, (chat) => ({
    ...chat,
    updatedAt: Date.now(),
    messages: updateLast(chat.messages, change),
  }))

/**
 * Conversas com o assistente. As mensagens ficam na pasta de dados do app
 * (não na biblioteca). O modelo roda no processo principal; aqui só chegam
 * os eventos da resposta.
 */
export const useAssistant = create<AssistantState>()(
  persist(
    (set, get) => ({
      status: null,
      chats: [],
      currentId: null,
      busyId: null,
      recentModels: [],

      loadStatus: async () => {
        try {
          set({ status: await api.assistant.status() })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
      saveSettings: async (input) => {
        try {
          set({ status: await api.assistant.saveSettings(input) })
          if (input.model)
            set({
              recentModels: [input.model, ...get().recentModels.filter((m) => m !== input.model)].slice(0, 5),
            })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
      addReadFolder: async () => {
        try {
          const status = await api.assistant.addReadFolder()
          if (status) set({ status })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
      removeReadFolder: async (name) => {
        try {
          set({ status: await api.assistant.removeReadFolder(name) })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
      openEnvFile: async () => {
        try {
          toast.info(`Abrindo ${await api.assistant.openEnvFile()}`)
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },

      draft: '',
      setDraft: (draft) => set({ draft }),
      newChat: () => set({ currentId: null }),
      openChat: (id) => set({ currentId: id }),
      removeChat: (id) =>
        set({
          chats: get().chats.filter((c) => c.id !== id),
          currentId: get().currentId === id ? null : get().currentId,
        }),

      send: async (text) => {
        const clean = text.trim()
        if (!clean || get().busyId) return
        const question = newMessage('user', clean)
        const reply = newMessage('assistant', '')

        let chatId = get().currentId
        if (chatId && get().chats.some((c) => c.id === chatId)) {
          set({
            chats: updateChat(get().chats, chatId, (c) => ({
              ...c,
              updatedAt: Date.now(),
              messages: [...c.messages, question, reply],
            })),
          })
        } else {
          chatId = uid('c')
          const chat: Chat = {
            id: chatId,
            title: clean.slice(0, 80),
            messages: [question, reply],
            updatedAt: Date.now(),
          }
          set({ chats: [chat, ...get().chats].slice(0, MAX_CHATS), currentId: chatId })
        }

        const turns = toTurns(
          get()
            .chats.find((c) => c.id === chatId)!
            .messages.slice(0, -1),
        )
        set({ busyId: chatId })
        try {
          await api.assistant.send(chatId, turns)
        } catch (err) {
          set({
            busyId: null,
            chats: updateReply(get().chats, chatId, (m) => ({ ...m, error: errorMessage(err) })),
          })
        }
      },

      retry: async () => {
        const { chats, currentId, busyId } = get()
        const chat = chats.find((c) => c.id === currentId)
        if (!chat || busyId) return
        const lastUser = [...chat.messages].reverse().find((m) => m.role === 'user')
        if (!lastUser) return
        const cut = chat.messages.lastIndexOf(lastUser)
        set({ chats: updateChat(chats, chat.id, (c) => ({ ...c, messages: c.messages.slice(0, cut) })) })
        await get().send(lastUser.text)
      },
      editLast: () => {
        const { chats, currentId, busyId } = get()
        const chat = chats.find((c) => c.id === currentId)
        if (!chat || busyId) return
        const lastUser = [...chat.messages].reverse().find((m) => m.role === 'user')
        if (!lastUser) return
        const cut = chat.messages.lastIndexOf(lastUser)
        set({
          draft: lastUser.text,
          chats: updateChat(chats, chat.id, (c) => ({ ...c, messages: c.messages.slice(0, cut) })),
        })
      },

      stop: () => {
        const { busyId } = get()
        if (busyId) void api.assistant.stop(busyId)
      },

      applyProposal: async (chatId, proposalId) => {
        const card = findProposal(get().chats, chatId, proposalId)
        if (!card || (card.status !== 'pending' && card.status !== 'error')) return
        const patch = (change: Partial<ProposalCardState>) =>
          set({ chats: updateProposal(get().chats, chatId, proposalId, (p) => ({ ...p, ...change })) })
        patch({ status: 'busy' })
        try {
          if (card.local) {
            const done = applyLocal(card.local)
            if (done.undo) localUndo.set(proposalId, done.undo)
            patch({
              status: 'applied',
              result: done.summary,
              canUndo: !!done.undo,
              createdId: done.createdId,
            })
          } else {
            const done = await api.assistant.apply(proposalId)
            patch({
              status: 'applied',
              result: done.summary,
              canUndo: done.canUndo,
              ...(done.open ? { open: done.open } : {}),
            })
          }
        } catch (err) {
          patch({ status: 'error', result: errorMessage(err) })
        }
      },
      undoProposal: async (chatId, proposalId) => {
        const card = findProposal(get().chats, chatId, proposalId)
        if (!card || card.status !== 'applied') return
        try {
          let message: string
          if (card.local) {
            const undo = localUndo.get(proposalId)
            if (!undo) throw new Error('Não dá mais para desfazer (o app foi reiniciado).')
            message = undo()
            localUndo.delete(proposalId)
          } else {
            message = await api.assistant.undo(proposalId)
          }
          set({
            chats: updateProposal(get().chats, chatId, proposalId, (p) => ({
              ...p,
              status: 'undone',
              result: message,
              canUndo: false,
            })),
          })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },
      cancelProposal: (chatId, proposalId) => {
        void api.assistant.discard(proposalId).catch(() => undefined)
        set({ chats: updateProposal(get().chats, chatId, proposalId, (p) => ({ ...p, status: 'canceled' })) })
      },
      answer: async (chatId, option) => {
        set({
          chats: updateChat(get().chats, chatId, (c) => ({
            ...c,
            messages: c.messages.map((m) =>
              m.question && !m.question.answered
                ? { ...m, question: { ...m.question, answered: option } }
                : m,
            ),
          })),
        })
        await get().send(option)
      },
      filterNoticeOff: false,
      dismissFilterNotice: () => set({ filterNoticeOff: true }),
    }),
    {
      name: 'assistant-chats',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({
        chats: s.chats,
        currentId: s.currentId,
        recentModels: s.recentModels,
        filterNoticeOff: s.filterNoticeOff,
      }),
    },
  ),
)

// Eventos da resposta em andamento (texto aos poucos, ações, fim ou erro).
api.assistant.onEvent(({ chatId, event }) => {
  const { chats } = useAssistant.getState()
  useAssistant.setState({
    ...(endsReply(event) ? { busyId: null } : {}),
    chats: updateReply(chats, chatId, (m) => applyEvent(m, event)),
  })
})
