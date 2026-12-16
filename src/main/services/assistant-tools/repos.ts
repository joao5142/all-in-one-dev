import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { gitCommitsInSource } from '../git-repos'
import { kb, caminho, periodo, type ToolContext } from './context'

/** Repositórios autorizados: só leitura (arquivos, busca e commits). */
export function repoTools(ctx: ToolContext): ToolSet {
  const { repos, gitIdentities, run } = ctx

  const repo = (name: string): (typeof repos)[number] => {
    const found = repos.find((r) => r.name.toLowerCase() === name.trim().toLowerCase())
    if (!found)
      throw new Error(
        `Repositório "${name}" não autorizado. Disponíveis: ${repos.map((r) => r.name).join(', ')}.`,
      )
    return found
  }
  const repoName = z
    .string()
    .describe(`Apelido do repositório. Disponíveis: ${repos.map((r) => r.name).join(', ')}.`)
  /** Repositórios: só existem ferramentas de leitura. */
  const repoTools: ToolSet =
    repos.length === 0
      ? {}
      : {
          repo_listar_pasta: tool({
            description:
              'Lista uma pasta de um repositório autorizado (somente leitura). Use "" para a raiz.',
            inputSchema: z.object({ repo: repoName, caminho: caminho.default('') }),
            execute: ({ repo: name, caminho }) =>
              run(
                'list',
                `[${name}] ${caminho || '(raiz)'}`,
                () => repo(name).sandbox.list(caminho),
                (r) => `${r.entries.length} itens`,
              ),
          }),
          repo_ler_arquivo: tool({
            description: 'Lê um arquivo de texto de um repositório autorizado (somente leitura, até 256 KB).',
            inputSchema: z.object({ repo: repoName, caminho }),
            execute: ({ repo: name, caminho }) =>
              run(
                'read',
                `[${name}] ${caminho}`,
                () => repo(name).sandbox.read(caminho),
                (r) => kb(r.bytes),
              ),
          }),
          repo_buscar_texto: tool({
            description:
              'Procura um texto nos arquivos de um repositório autorizado (pula node_modules, .git, dist…).',
            inputSchema: z.object({ repo: repoName, texto: z.string(), pasta: caminho.default('') }),
            execute: ({ repo: name, texto, pasta }) =>
              run(
                'search',
                `[${name}] "${texto}"`,
                () => repo(name).sandbox.search(texto, pasta),
                (r) => `${r.hits.length} resultados`,
              ),
          }),
          repo_commits: tool({
            description:
              'Commits (git log) de uma fonte autorizada num período: data, repositório e mensagem. A fonte pode ser um repositório ou uma pasta com vários. Por padrão só os commits do usuário (e-mail do git).',
            inputSchema: z.object({
              repo: repoName,
              ...periodo,
              autor: z.string().optional().describe('Outro autor. Omita para os commits do usuário.'),
              todos_autores: z.boolean().optional(),
            }),
            execute: ({ repo: name, desde, ate, autor, todos_autores }) =>
              run(
                'read',
                `[${name}] commits ${desde} a ${ate}`,
                () =>
                  gitCommitsInSource(repo(name).path, {
                    since: desde,
                    until: ate,
                    author: autor,
                    identities: gitIdentities,
                    allAuthors: todos_autores,
                  }).then(({ authors, ...r }) =>
                    r.commits.length === 0 ? { ...r, autores_no_periodo: authors } : r,
                  ),
                (r) =>
                  `${r.commits.length} commits em ${r.repos} ${r.repos === 1 ? 'repositório' : 'repositórios'}`,
              ),
          }),
        }
  return repoTools
}
