import type { ApplyResult, OpenTarget } from '../../shared/assistant'

/** O que o app faz quando o usuário clica no botão do cartão. */
export interface Applied {
  summary: string
  open?: OpenTarget
  /** Desfaz o que foi feito; devolve uma frase do que voltou. Ausente = não dá para desfazer. */
  undo?: () => Promise<string>
}

interface Pending {
  chatId: string
  apply: () => Promise<Applied>
  undo: (() => Promise<string>) | null
  state: 'pending' | 'applied' | 'undone'
}

const MAX = 300

/**
 * Propostas do assistente esperando o clique do usuário. Ficam só na memória:
 * depois de reiniciar o app, um cartão antigo diz que expirou e pede de novo.
 */
export class ProposalRegistry {
  private readonly items = new Map<string, Pending>()
  private seq = 0

  add(chatId: string, apply: () => Promise<Applied>): string {
    const id = `p${Date.now().toString(36)}${(this.seq++).toString(36)}`
    this.items.set(id, { chatId, apply, undo: null, state: 'pending' })
    for (const old of [...this.items.keys()].slice(0, Math.max(0, this.items.size - MAX)))
      this.items.delete(old)
    return id
  }

  private get(id: unknown): Pending {
    const item = typeof id === 'string' ? this.items.get(id) : undefined
    if (!item) throw new Error('Esta proposta expirou (o app foi reiniciado). Peça de novo ao assistente.')
    return item
  }

  async apply(id: unknown): Promise<ApplyResult> {
    const item = this.get(id)
    if (item.state !== 'pending') throw new Error('Esta proposta já foi aplicada.')
    const done = await item.apply()
    item.state = 'applied'
    item.undo = done.undo ?? null
    return { summary: done.summary, canUndo: item.undo !== null, ...(done.open ? { open: done.open } : {}) }
  }

  async undo(id: unknown): Promise<string> {
    const item = this.get(id)
    if (item.state !== 'applied' || !item.undo) throw new Error('Não há o que desfazer.')
    const message = await item.undo()
    item.state = 'undone'
    item.undo = null
    return message
  }

  discard(id: unknown): void {
    if (typeof id === 'string' && this.items.get(id)?.state === 'pending') this.items.delete(id)
  }

  /** Apaga as propostas de uma conversa (ao apagar a conversa). */
  forget(chatId: string): void {
    for (const [id, item] of this.items) if (item.chatId === chatId) this.items.delete(id)
  }
}
