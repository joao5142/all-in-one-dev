import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { type ToolContext } from './context'

/** Pedido fora do alcance: a tela mostra o que o assistente faz. */
export function scopeTools(ctx: ToolContext): ToolSet {
  const { run } = ctx
  return {
    fora_do_alcance: tool({
      description:
        'Chame quando o pedido estiver fora do que você consegue fazer com as suas ferramentas (ex.: rodar comando, mexer fora da biblioteca, internet, gerar PDF). A tela mostra ao usuário a lista do que você faz. Depois responda em uma ou duas frases.',
      inputSchema: z.object({
        pedido: z.string().describe('O que o usuário pediu, em poucas palavras.'),
        motivo: z.string().describe('Por que não dá, em uma frase.'),
      }),
      execute: ({ pedido, motivo }) =>
        run(
          'scope',
          pedido.slice(0, 120),
          async () => ({ registrado: true, motivo }),
          () => motivo.slice(0, 200),
        ),
    }),
  }
}
