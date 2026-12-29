import type { ModelMessage } from 'ai'
import { ACTIVITY_TOOLS } from './assistant-grounding'
import { TOOL_INTENT } from '../../shared/assistant-intent'

/** Uma leitura feita pelo modelo numa resposta anterior. A saída já passou pela guarda de credenciais. */
export interface ToolRecord {
  name: string
  input: unknown
  /** JSON devolvido pela ferramenta. */
  output: string
}

const MAX_ONE = 80_000
const MAX_TOTAL = 120_000
const MAX_CHATS = 12
const TTL_MS = 30 * 60_000
/** Não valem depois: conversa com a tela, ou dados que a interface muda sem avisar aqui. */
const SKIP = new Set(['perguntar', 'fora_do_alcance', 'snippets_listar', 'tarefas_listar'])

/**
 * O que o assistente leu nas respostas anteriores de cada conversa, para "detalha o dia 16"
 * não obrigar a ler tudo de novo (nem deixar o modelo chutar). Fica só na memória do processo
 * principal: some ao fechar o app, não vai para o disco e nem passa pela interface.
 */
export class ToolMemory {
  private readonly chats = new Map<string, Array<ToolRecord & { at: number }>>()

  constructor(private readonly now: () => number = Date.now) {}

  remember(chatId: string, records: ToolRecord[]): void {
    const useful = records.filter(
      (r) => !SKIP.has(r.name) && !TOOL_INTENT[r.name] && !/^\{"erro":/.test(r.output),
    )
    if (useful.length === 0) return
    const key = (r: ToolRecord): string => `${r.name}:${JSON.stringify(r.input)}`
    const fresh = new Map(useful.map((r) => [key(r), { ...r, at: this.now() }]))
    const old = (this.chats.get(chatId) ?? []).filter((r) => !fresh.has(key(r)))
    this.chats.delete(chatId) // volta para o fim: a mais usada é a última a sair
    this.chats.set(chatId, [...old, ...fresh.values()])
    if (this.chats.size > MAX_CHATS) this.chats.delete(this.chats.keys().next().value as string)
  }

  /** As leituras ainda válidas, das mais antigas para as mais novas, dentro do limite de tamanho. */
  recall(chatId: string): ToolRecord[] {
    const kept: ToolRecord[] = []
    let size = 0
    for (const { at, ...r } of (this.chats.get(chatId) ?? []).toReversed()) {
      if (this.now() - at > TTL_MS) continue
      const output =
        r.output.length > MAX_ONE
          ? `${r.output.slice(0, MAX_ONE)}… [cortado: chame de novo se precisar do resto]`
          : r.output
      if (size + output.length > MAX_TOTAL) continue
      size += output.length
      kept.unshift({ ...r, output })
    }
    return kept
  }

  /**
   * Um cartão foi aplicado ou desfeito: arquivos e horas mudaram. Commits e sessões continuam
   * valendo; o levantamento das Horas não, porque ele diz quais dias ainda faltam lançar.
   */
  invalidate(): void {
    for (const [id, list] of this.chats)
      this.chats.set(
        id,
        list.filter((r) => ACTIVITY_TOOLS.has(r.name) && r.name !== 'horas_levantar_atividade'),
      )
  }
}

/** Leituras já feitas, no formato em que o modelo as viu: as chamadas e, em seguida, os resultados. */
export function readsAsMessages(records: ToolRecord[], prefix = 'lembrado'): ModelMessage[] {
  if (records.length === 0) return []
  const id = (i: number): string => `${prefix}_${i}`
  return [
    {
      role: 'assistant',
      content: records.map((r, i) => ({
        type: 'tool-call' as const,
        toolCallId: id(i),
        toolName: r.name,
        input: r.input ?? {},
      })),
    },
    {
      role: 'tool',
      content: records.map((r, i) => ({
        type: 'tool-result' as const,
        toolCallId: id(i),
        toolName: r.name,
        output: { type: 'text' as const, value: r.output },
      })),
    },
  ]
}

/** Repõe as leituras antes da última resposta do assistente, como as chamadas de ferramenta que foram. */
export function withRecall(messages: ModelMessage[], records: ToolRecord[]): ModelMessage[] {
  const at = messages.findLastIndex((m) => m.role === 'assistant')
  if (at < 0 || records.length === 0) return messages
  return [...messages.slice(0, at), ...readsAsMessages(records), ...messages.slice(at)]
}
