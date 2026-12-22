/**
 * Confere se uma resposta se apoia no que as ferramentas devolveram. Modelos pequenos às vezes
 * "inventam" commits e atividades quando a ferramenta volta vazia (ou nem é chamada); o usuário
 * precisa saber disso antes de lançar horas em cima de dados falsos.
 */

/** Ferramentas que leem o que o usuário fez (commits e sessões do Claude Code). */
export const ACTIVITY_TOOLS = new Set([
  'horas_levantar_atividade',
  'repo_commits',
  'claude_code_sessoes',
  'claude_code_ler_sessao',
])

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

const QUOTE = /["“”«»]([^"“”«»\n]{10,200})["“”«»]/g

export interface GroundingInput {
  text: string
  /** Saídas das ferramentas nesta resposta, como texto. */
  toolOutputs: string[]
  /** Ferramentas chamadas nesta resposta. */
  toolNames: string[]
  /** Mensagens anteriores da conversa (do usuário e do assistente). */
  history: string[]
}

/** Avisos para mostrar junto da resposta (vazio quando está tudo apoiado). */
export function groundingWarnings({ text, toolOutputs, toolNames, history }: GroundingInput): string[] {
  const warnings: string[] = []
  const sources = normalize([...toolOutputs, ...history].join('\n'))
  const quotes = [...text.matchAll(QUOTE)].map((m) => m[1].trim())
  const missing = quotes.filter((q) => !sources.includes(normalize(q)))
  if (missing.length >= 2 && missing.length / quotes.length >= 0.5)
    warnings.push(
      `${missing.length} de ${quotes.length} trechos entre aspas não aparecem em nada que as ferramentas leram (ex.: "${missing[0]}"). Podem ter sido inventados pelo modelo: confira antes de usar.`,
    )
  const readActivity = toolNames.some((n) => ACTIVITY_TOOLS.has(n))
  const dates = text.match(/\b\d{1,2}\/\d{1,2}\b/g)?.length ?? 0
  if (!readActivity && dates >= 2 && /\bcommits?\b|sess(ao|oes|ão|ões)\s+do\s+claude/i.test(text))
    warnings.push(
      'Nesta resposta nenhum commit nem sessão do Claude Code foi lido. As atividades listadas não vieram das suas fontes.',
    )
  return warnings
}
