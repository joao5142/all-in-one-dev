import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { type ToolContext } from './context'

/** Pedido fora do alcance: a tela mostra o que o assistente faz. */
export function scopeTools(ctx: ToolContext): ToolSet {
  const { run, ask } = ctx
  return {
    perguntar: tool({
      description:
        'Faz uma pergunta curta com 2 a 6 opções fechadas; cada opção vira um botão para o usuário. Use quando só falta uma escolha (qual projeto, qual período, qual arquivo). Pergunta aberta: escreva no texto, sem esta ferramenta. Depois de chamar, termine a resposta.',
      inputSchema: z.object({
        pergunta: z.string().describe('A pergunta, em uma frase.'),
        opcoes: z.array(z.string().min(1).max(60)).min(2).max(6).describe('As respostas possíveis, curtas.'),
      }),
      execute: ({ pergunta, opcoes }) =>
        run(
          'ask',
          pergunta.slice(0, 120),
          async () => ({ resultado: ask(pergunta, [...new Set(opcoes.map((o) => o.trim()))]) }),
          () => `${opcoes.length} opções`,
        ),
    }),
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
