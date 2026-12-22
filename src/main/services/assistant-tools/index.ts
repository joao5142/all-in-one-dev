import type { ToolSet } from 'ai'
import { appDataTools } from './app-data'
import { claudeCodeTools } from './claude-code'
import { createToolContext, type ToolDeps } from './context'
import { fileTools } from './files'
import { hoursTools } from './hours'
import { projectTools } from './projects'
import { proposalTools } from './proposals'
import { repoTools } from './repos'
import { scopeTools } from './scope'

export type { ToolDeps } from './context'

/**
 * As ferramentas que o modelo recebe, um arquivo por assunto. Nenhuma toca no
 * disco direto: arquivos passam pela cerca (`AssistantSandbox`) e as Horas pelo
 * `HoursService`. Erros voltam como texto para o modelo se corrigir e aparecem
 * na tela. Quais das que alteram chegam ao modelo decide `gateTools`
 * (shared/assistant-intent.ts), pelo que o usuário pediu.
 */
export function createAssistantTools(deps: ToolDeps): ToolSet {
  const ctx = createToolContext(deps)
  return {
    ...scopeTools(ctx),
    ...proposalTools(ctx),
    ...projectTools(ctx),
    ...repoTools(ctx),
    ...claudeCodeTools(ctx),
    ...fileTools(ctx),
    ...hoursTools(ctx),
    ...appDataTools(ctx),
  }
}
