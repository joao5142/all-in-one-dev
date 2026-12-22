import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import builtin from '../../../shared/snippets.json'
import type { ToolContext } from './context'

interface StoredSnippet {
  id: string
  category: string
  title: string
  code: string
  desc?: string
}
interface StoredTask {
  id: string
  text: string
  priority: 'alta' | 'media' | 'baixa'
  tags: string[]
  done: boolean
}

/** Lê o estado salvo de um store da interface (formato do `persist` do Zustand). */
async function readState<T>(ctx: ToolContext, key: string): Promise<T | null> {
  const raw = await ctx.readAppData(key)
  if (!raw) return null
  try {
    return (JSON.parse(raw) as { state?: T }).state ?? null
  } catch {
    return null
  }
}

async function allSnippets(ctx: ToolContext) {
  const state = await readState<{ custom?: StoredSnippet[]; hiddenBuiltins?: string[] }>(ctx, 'snippets')
  const hidden = new Set(state?.hiddenBuiltins ?? [])
  const builtins = (builtin as Array<Omit<StoredSnippet, 'id'>>)
    .map((s, i) => ({ ...s, id: `builtin-${i}`, seu: false }))
    .filter((s) => !hidden.has(s.id))
  return [...(state?.custom ?? []).map((s) => ({ ...s, seu: true })), ...builtins]
}

/** Tags e prioridade escritas no texto, como na tela do Foco: "#trabalho", "!alta". */
function parseTask(text: string) {
  const tags = [...text.matchAll(/#([\p{L}\p{N}_-]+)/gu)].map((m) => m[1].toLowerCase())
  const prio = /!(alta|media|média|baixa)\b/i.exec(text)?.[1]?.toLowerCase().replace('é', 'e')
  const clean = text
    .replace(/#[\p{L}\p{N}_-]+/gu, '')
    .replace(/!(alta|media|média|baixa)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
  return { clean, tags, priority: prio as StoredTask['priority'] | undefined }
}

/**
 * Snippets (aba Snippets do Código) e tarefas (Foco e tela inicial). Ficam nos
 * dados do app, fora da biblioteca: aqui só se lê. Criar, editar e concluir
 * viram cartões que a própria interface aplica no clique do usuário.
 */
export function appDataTools(ctx: ToolContext): ToolSet {
  const { run, propose } = ctx
  return {
    snippets_listar: tool({
      description:
        'Snippets (aba Snippets do Código): lista os comandos e trechos guardados, os do usuário e os que vêm com o app. Filtre por texto ou categoria.',
      inputSchema: z.object({
        busca: z.string().optional(),
        categoria: z.string().optional(),
      }),
      execute: ({ busca, categoria }) =>
        run(
          'read',
          'Snippets',
          async () => {
            const q = (busca ?? '').toLowerCase()
            const list = (await allSnippets(ctx)).filter(
              (s) =>
                (!categoria || s.category.toLowerCase() === categoria.toLowerCase()) &&
                (!q || `${s.title} ${s.code} ${s.desc ?? ''} ${s.category}`.toLowerCase().includes(q)),
            )
            return { total: list.length, snippets: list.slice(0, 60) }
          },
          (r) => `${r.total} snippets`,
        ),
    }),
    snippets_criar: tool({
      description: 'Snippets: propõe guardar um snippet novo (cartão para o usuário aprovar).',
      inputSchema: z.object({
        titulo: z.string().min(1).max(120),
        categoria: z.string().min(1).max(30).describe('Ex.: git, docker, sql, regex, shell, css.'),
        codigo: z.string().min(1).max(4000),
        descricao: z.string().max(300).optional(),
      }),
      execute: ({ titulo, categoria, codigo, descricao }) =>
        run(
          'propose',
          `Snippet “${titulo}”`,
          async () => {
            const category = categoria.trim().toLowerCase()
            return propose(
              {
                title: 'Adicionar snippet',
                subtitle: 'Código · Snippets',
                action: 'Adicionar snippet',
                preview: {
                  type: 'snippet',
                  title: titulo,
                  category,
                  code: codigo,
                  ...(descricao ? { desc: descricao } : {}),
                },
                open: { type: 'snippets' },
                local: {
                  type: 'snippet-add',
                  title: titulo,
                  category,
                  code: codigo,
                  ...(descricao ? { desc: descricao } : {}),
                },
              },
              null,
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    snippets_editar: tool({
      description:
        'Snippets: propõe alterar um snippet do usuário (id de snippets_listar, campo "seu": true). Os que vêm com o app não mudam: crie um novo.',
      inputSchema: z.object({
        id: z.string(),
        titulo: z.string().max(120).optional(),
        categoria: z.string().max(30).optional(),
        codigo: z.string().max(4000).optional(),
        descricao: z.string().max(300).optional(),
      }),
      execute: ({ id, titulo, categoria, codigo, descricao }) =>
        run(
          'propose',
          `Snippet ${id}`,
          async () => {
            const current = (await allSnippets(ctx)).find((s) => s.id === id)
            if (!current) throw new Error('Snippet não encontrado. Use o id de snippets_listar.')
            if (!current.seu)
              throw new Error('Os snippets que vêm com o app não mudam. Proponha um novo com snippets_criar.')
            const next = {
              title: titulo ?? current.title,
              category: (categoria ?? current.category).toLowerCase(),
              code: codigo ?? current.code,
              desc: descricao ?? current.desc,
            }
            return propose(
              {
                title: 'Editar snippet',
                subtitle: current.title,
                action: 'Aplicar mudanças',
                preview: { type: 'snippet', ...next },
                open: { type: 'snippets' },
                local: { type: 'snippet-edit', id, ...next },
              },
              null,
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    snippets_apagar: tool({
      description: 'Snippets: propõe apagar um snippet (os do app ficam escondidos e dá para restaurar).',
      inputSchema: z.object({ id: z.string() }),
      execute: ({ id }) =>
        run(
          'propose',
          `Snippet ${id}`,
          async () => {
            const current = (await allSnippets(ctx)).find((s) => s.id === id)
            if (!current) throw new Error('Snippet não encontrado. Use o id de snippets_listar.')
            return propose(
              {
                title: 'Apagar snippet',
                subtitle: current.seu
                  ? 'Código · Snippets'
                  : 'Vem com o app: fica escondido e dá para restaurar',
                action: 'Apagar snippet',
                danger: true,
                preview: {
                  type: 'snippet',
                  title: current.title,
                  category: current.category,
                  code: current.code,
                },
                local: { type: 'snippet-delete', id },
              },
              null,
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    tarefas_listar: tool({
      description: 'Tarefas (Foco e tela inicial): lista as tarefas, com prioridade e #tags.',
      inputSchema: z.object({ filtro: z.enum(['abertas', 'feitas', 'todas']).default('abertas') }),
      execute: ({ filtro }) =>
        run(
          'read',
          `Tarefas · ${filtro}`,
          async () => {
            const tasks = (await readState<{ tasks?: StoredTask[] }>(ctx, 'tasks'))?.tasks ?? []
            const list = tasks.filter((t) =>
              filtro === 'todas' ? true : filtro === 'feitas' ? t.done : !t.done,
            )
            return {
              total: list.length,
              tarefas: list.slice(0, 100).map((t) => ({
                id: t.id,
                texto: t.text,
                prioridade: t.priority,
                tags: t.tags,
                feita: t.done,
              })),
            }
          },
          (r) => `${r.total} tarefas`,
        ),
    }),
    tarefas_criar: tool({
      description:
        'Tarefas: propõe criar uma tarefa no Foco. Tags e prioridade podem vir no texto ("#trabalho", "!alta") ou nos campos.',
      inputSchema: z.object({
        texto: z.string().min(1).max(300),
        tags: z.array(z.string().max(30)).max(8).optional(),
        prioridade: z.enum(['alta', 'media', 'baixa']).optional(),
      }),
      execute: ({ texto, tags, prioridade }) =>
        run(
          'propose',
          `Tarefa “${texto.slice(0, 60)}”`,
          async () => {
            const parsed = parseTask(texto)
            if (!parsed.clean) throw new Error('A tarefa ficou sem texto.')
            const allTags = [
              ...new Set([...parsed.tags, ...(tags ?? []).map((t) => t.replace(/^#/, '').toLowerCase())]),
            ]
            const priority = prioridade ?? parsed.priority ?? 'media'
            return propose(
              {
                title: 'Criar tarefa',
                subtitle: 'Foco · Tarefas',
                action: 'Criar tarefa',
                preview: { type: 'task', text: parsed.clean, tags: allTags, priority },
                open: { type: 'focus' },
                local: { type: 'task-add', text: parsed.clean, tags: allTags, priority },
              },
              null,
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    tarefas_concluir: tool({
      description: 'Tarefas: propõe marcar uma tarefa como feita (id de tarefas_listar).',
      inputSchema: z.object({ id: z.string() }),
      execute: ({ id }) =>
        run(
          'propose',
          `Tarefa ${id}`,
          async () => {
            const tasks = (await readState<{ tasks?: StoredTask[] }>(ctx, 'tasks'))?.tasks ?? []
            const task = tasks.find((t) => t.id === id)
            if (!task) throw new Error('Tarefa não encontrada. Use o id de tarefas_listar.')
            if (task.done) throw new Error('Essa tarefa já está feita.')
            return propose(
              {
                title: 'Concluir tarefa',
                subtitle: 'Foco · Tarefas',
                action: 'Marcar como feita',
                preview: { type: 'task', text: task.text, tags: task.tags, priority: task.priority },
                open: { type: 'focus' },
                local: { type: 'task-done', id },
              },
              null,
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
  }
}
