import type { AssistantActivity, AssistantEvent, AssistantUsage, ChatTurn } from '@shared/assistant'
import { uid } from './id'

/**
 * Conversa com um modelo, comum ao Assistente e ao agente SQL: a mensagem e
 * como cada evento da resposta (texto aos poucos, ações, fim, erro) muda ela.
 */
export interface ChatMessage extends ChatTurn {
  id: string
  /** O que o modelo leu ou alterou para dar esta resposta. */
  activities: AssistantActivity[]
  usage: AssistantUsage | null
  error: string | null
}

export function newMessage(role: ChatTurn['role'], text: string): ChatMessage {
  return { id: uid('m'), role, text, activities: [], usage: null, error: null }
}

/** O evento encerra a resposta (a conversa deixa de estar ocupada). */
export const endsReply = (event: AssistantEvent): boolean => event.type === 'done' || event.type === 'error'

/** Aplica um evento à resposta em andamento. */
export function applyEvent(m: ChatMessage, event: AssistantEvent): ChatMessage {
  switch (event.type) {
    case 'text':
      return { ...m, text: m.text + event.delta }
    case 'activity':
      // Uma ação chega duas vezes: ao começar (running) e ao terminar, com o mesmo id.
      return {
        ...m,
        activities: m.activities.some((a) => a.id === event.activity.id)
          ? m.activities.map((a) => (a.id === event.activity.id ? event.activity : a))
          : [...m.activities, event.activity],
      }
    default:
      return {
        ...m,
        text: m.text.trim(),
        usage: event.type === 'done' ? event.usage : m.usage,
        error: event.type === 'error' ? event.message : m.error,
        // Parou no meio: o que ainda rodava não terminou.
        activities: m.activities.map((a) =>
          a.running ? { ...a, running: false, ok: false, detail: 'interrompido' } : a,
        ),
      }
  }
}

/** Muda a última mensagem (a resposta em andamento) de uma lista. */
export function updateLast(messages: ChatMessage[], change: (m: ChatMessage) => ChatMessage): ChatMessage[] {
  return messages.map((m, i) => (i === messages.length - 1 ? change(m) : m))
}

/** Só papel e texto, para mandar ao processo principal. */
export const toTurns = (messages: ChatMessage[]): ChatTurn[] =>
  messages.map(({ role, text }) => ({ role, text }))

/** Verbo de cada tipo de ação, no passado ("leu", "criou"). Cada tela pode trocar. */
export const ACTIVITY_VERB: Record<string, string> = {
  list: 'listou',
  read: 'leu',
  search: 'buscou',
  create: 'criou',
  edit: 'editou',
  move: 'moveu',
  delete: 'apagou',
  hours: 'lançou',
  scope: 'fora do alcance',
}
