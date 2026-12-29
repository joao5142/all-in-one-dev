import type {
  AssistantActivity,
  AssistantEvent,
  AssistantQuestion,
  AssistantUsage,
  ChatTurn,
  ProposalStatus,
  ProposalView,
} from '@shared/assistant'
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
  /** Alterações propostas: cada uma vira um cartão que o usuário aprova. */
  proposals?: ProposalCardState[]
  /** Pergunta com opções (botões) no fim da resposta. */
  question?: AssistantQuestion & { answered?: string }
  /** Avisos do app sobre a resposta (ex.: trechos que nenhuma ferramenta leu). */
  warnings?: string[]
}

export interface ProposalCardState extends ProposalView {
  status: ProposalStatus
  /** O que aconteceu, depois do clique: "Nota criada em …" ou a mensagem de erro. */
  result?: string
  canUndo?: boolean
  /** Snippets e tarefas: o id criado, para desfazer. */
  createdId?: string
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
    case 'proposal':
      return { ...m, proposals: [...(m.proposals ?? []), { ...event.proposal, status: 'pending' }] }
    case 'question':
      return { ...m, question: event.question }
    case 'warning':
      return { ...m, warnings: [...(m.warnings ?? []), event.message] }
    case 'retry':
      // Segunda volta: fica o que foi lido e proposto; o texto da primeira tentativa sai.
      return { ...m, text: '' }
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

const STATUS_NOTE: Record<ProposalStatus, string> = {
  pending: 'ainda sem resposta do usuário',
  busy: 'aplicando',
  applied: 'APLICADO pelo usuário',
  undone: 'aplicado e depois desfeito pelo usuário',
  canceled: 'CANCELADO pelo usuário',
  error: 'deu erro ao aplicar',
}

/** O que havia no cartão, em poucas palavras: o período e, nas Horas, cada dia proposto. */
const cardContent = (p: ProposalCardState): string => {
  const days = p.preview.type === 'hours' ? p.preview.rows.map((r) => r.data) : []
  const detail = [p.subtitle, days.length > 1 && days.length <= 40 ? `dias: ${days.join(', ')}` : '']
    .filter(Boolean)
    .join(' · ')
  return detail ? ` (${detail})` : ''
}

/**
 * Só papel e texto, para mandar ao processo principal. Na resposta do
 * assistente entra, entre colchetes, o que havia em cada cartão e o que
 * aconteceu com ele, a escolha feita numa pergunta e os avisos que o app deu
 * sobre aquela resposta, para o modelo saber o que já foi feito (e por que
 * algo não foi) em vez de acreditar no que ele mesmo escreveu.
 */
export const toTurns = (messages: ChatMessage[]): ChatTurn[] =>
  messages.map(({ role, text, proposals, question, warnings }) => {
    if (role !== 'assistant') return { role, text }
    const notes = (proposals ?? []).map(
      (p) =>
        `[Cartão "${p.title}"${cardContent(p)}: ${STATUS_NOTE[p.status]}${p.result ? ` (${p.result})` : ''}]`,
    )
    if (question) notes.push(`[Perguntou "${question.text}" com as opções: ${question.options.join(', ')}]`)
    for (const warning of warnings ?? []) notes.push(`[Aviso do app sobre esta resposta: ${warning}]`)
    return { role, text: notes.length ? `${text}\n\n${notes.join('\n')}`.trim() : text }
  })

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
  propose: 'propôs',
  ask: 'perguntou',
}
