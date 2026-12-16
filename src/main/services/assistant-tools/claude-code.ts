import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { periodo, type ToolContext } from './context'

/** Histórico do Claude Code: sessões resumidas, só leitura. */
export function claudeCodeTools(ctx: ToolContext): ToolSet {
  const { claudeCode, run } = ctx
  /** Claude Code: sessões resumidas, somente leitura. */
  const claudeTools: ToolSet = !claudeCode
    ? {}
    : {
        claude_code_sessoes: tool({
          description:
            'Lista as sessões do Claude Code do usuário num período: pasta do projeto, data e o primeiro pedido. Use para saber no que ele trabalhou.',
          inputSchema: z.object({
            ...periodo,
            projeto: z.string().optional().describe('Trecho do nome/pasta do projeto.'),
          }),
          execute: ({ desde, ate, projeto }) =>
            run(
              'list',
              `Claude Code · sessões ${desde} a ${ate}${projeto ? ` · ${projeto}` : ''}`,
              () => claudeCode.listSessions({ since: desde, until: ate, project: projeto }),
              (r) => `${r.sessions.length} sessões`,
            ),
        }),
        claude_code_ler_sessao: tool({
          description:
            'Resume uma sessão do Claude Code: pedidos do usuário, respostas em texto e arquivos editados. Use o campo "file" de claude_code_sessoes.',
          inputSchema: z.object({
            arquivo: z.string(),
            so_pedidos: z.boolean().optional().describe('Só os pedidos do usuário (mais curto).'),
          }),
          execute: ({ arquivo, so_pedidos }) =>
            run(
              'read',
              `Claude Code · ${arquivo}`,
              () => claudeCode.readSession(arquivo, { requestsOnly: so_pedidos }),
              (r) => `${r.editedFiles.length} arquivos editados${r.truncated ? ' · resumida' : ''}`,
            ),
        }),
      }
  return claudeTools
}
