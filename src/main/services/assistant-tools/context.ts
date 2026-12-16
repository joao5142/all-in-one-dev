import { z } from 'zod'
import type { ActivityKind, AssistantActivity } from '../../../shared/assistant'
import type { AssistantSandbox } from '../assistant-sandbox'
import type { ClaudeCodeReader } from '../claude-code-reader'
import type { HoursService } from '../hours-service'
import type { ProjectsService } from '../projects-service'
import type { ProposalsService } from '../proposals-service'
import { isoDay } from '../../../shared/proposals'
import { redactDeep } from '../../../shared/redact'

/**
 * Contexto comum das ferramentas do assistente: dependências, a função que
 * registra cada ação (e oculta credenciais antes de devolver ao modelo) e os
 * campos que várias ferramentas usam.
 */
export interface ToolDeps {
  sandbox: AssistantSandbox
  hours: HoursService
  /** Propostas: leitura e rascunho novo (nunca altera uma existente). */
  proposals?: ProposalsService | null
  /** Repositórios cadastrados na tela de Projetos: só o estado do git e os commits. */
  projects?: ProjectsService | null
  /** Hoje (AAAA-MM-DD), no fuso do computador. */
  today?: string
  /** Repositórios e pastas extras: cercas SOMENTE LEITURA, uma por pasta. */
  repos?: Array<{ name: string; path: string; sandbox: AssistantSandbox }>
  /** Histórico do Claude Code, se o usuário ligou. */
  claudeCode?: ClaudeCodeReader | null
  /** Como o usuário aparece nos commits (Ajustes → Você no git). Vazio = o configurado no git. */
  gitIdentities?: string[]
  /** Chamado a cada ação, para a tela mostrar o que foi lido ou alterado. */
  onActivity: (activity: AssistantActivity) => void
}

/** Roda a ação, registra o resultado e devolve algo que o modelo entende mesmo em caso de erro. */
export type RunTool = <T>(
  kind: ActivityKind,
  target: string,
  task: () => Promise<T>,
  describe: (result: T) => string,
) => Promise<T | { erro: string }>

export interface ToolContext {
  sandbox: AssistantSandbox
  hours: HoursService
  proposals: ProposalsService | null
  projects: ProjectsService | null
  today: string
  repos: Array<{ name: string; path: string; sandbox: AssistantSandbox }>
  claudeCode: ClaudeCodeReader | null
  gitIdentities: string[]
  onActivity: ToolDeps['onActivity']
  run: RunTool
}

export function createToolContext({
  sandbox,
  hours,
  onActivity,
  repos = [],
  claudeCode = null,
  gitIdentities = [],
  proposals = null,
  projects = null,
  today = isoDay(new Date()),
}: ToolDeps): ToolContext {
  let seq = 0
  /** Roda a ação, registra o resultado e devolve algo que o modelo entende mesmo em caso de erro. */
  const run: RunTool = async <T>(
    kind: ActivityKind,
    target: string,
    task: () => Promise<T>,
    describe: (result: T) => string,
  ): Promise<T | { erro: string }> => {
    const id = `a${Date.now().toString(36)}${seq++}`
    onActivity({ id, kind, target, detail: '', ok: true, running: true })
    try {
      const raw = await task()
      // Guarda de credenciais: nada chega ao modelo sem passar por aqui.
      const { value: result, count } = redactDeep(raw)
      const hidden =
        count > 0 ? ` · ${count} ${count === 1 ? 'credencial ocultada' : 'credenciais ocultadas'}` : ''
      onActivity({ id, kind, target, detail: describe(raw) + hidden, ok: true })
      return result
    } catch (err) {
      const message = redactDeep(err instanceof Error ? err.message : String(err)).value
      onActivity({ id, kind, target, detail: message, ok: false })
      return { erro: message }
    }
  }
  return { sandbox, hours, onActivity, repos, claudeCode, gitIdentities, proposals, projects, today, run }
}

export const kb = (bytes: number): string =>
  bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`

export const caminho = z
  .string()
  .describe('Caminho relativo à biblioteca, com "/". Ex.: "Notas/Projetos/ideias.md".')
export const horasFields = {
  projeto: z.string().describe('Nome ou id do projeto das Horas.'),
  data: z.string().describe('AAAA-MM-DD.'),
  data_fim: z.string().describe('Último dia de um período, AAAA-MM-DD, no mesmo mês.'),
  tipo: z.enum(['trabalho', 'ferias', 'folga']),
  titulo: z.string().describe('O que foi feito, em uma ou duas frases.'),
  descricao: z.string().describe('Descrição detalhada em Markdown.'),
  horas: z
    .union([z.number(), z.string()])
    .describe('Horas: 1.5, "1:30" ou "1h30". Só em projetos que guardam horas.'),
}
export const periodo = { desde: z.string().describe('AAAA-MM-DD'), ate: z.string().describe('AAAA-MM-DD') }
