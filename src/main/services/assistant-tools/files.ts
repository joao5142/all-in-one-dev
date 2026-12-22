import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { lineDiff } from '../../../shared/assistant'
import { kb, caminho, type ToolContext } from './context'

const PREVIEW_LINES = 12

/** "Notas/Deploy/x.md" → "Notas / Deploy". */
const folderOf = (rel: string): string => rel.split('/').slice(0, -1).join(' / ')

/** Como chamar o que vai ser criado, pela pasta principal. */
function noun(rel: string): string {
  const top = rel.split('/')[0]?.toLowerCase()
  const map: Record<string, string> = {
    notas: 'nota',
    wiki: 'página da Wiki',
    docs: 'documento',
    diagramas: 'diagrama',
    xml: 'arquivo XML',
    http: 'requisição HTTP',
    sql: 'consulta SQL',
    codigo: 'arquivo de código',
  }
  return map[top ?? ''] ?? 'arquivo'
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)
const FEMININE = new Set(['nota', 'página da Wiki', 'requisição HTTP', 'consulta SQL'])

/** Arquivos da biblioteca, sempre pela cerca (AssistantSandbox). */
export function fileTools(ctx: ToolContext): ToolSet {
  const { sandbox, run, propose } = ctx

  /** Cartão de edição: antes e depois linha a linha; desfazer volta o texto anterior. */
  const proposeEdit = (rel: string, before: string, after: string, write: () => Promise<unknown>) => {
    const diff = lineDiff(before, after)
    const changed = diff.filter((l) => l.op === '+' || l.op === '-').length
    return propose(
      {
        title: `Editar ${rel}`,
        subtitle: `${changed} ${changed === 1 ? 'linha muda' : 'linhas mudam'} · a versão atual fica guardada`,
        action: 'Aplicar mudanças',
        preview: { type: 'diff', path: rel, lines: diff },
        open: { type: 'library', path: rel },
      },
      async () => {
        await write()
        return {
          summary: `${rel} alterado`,
          open: { type: 'library', path: rel },
          undo: async () => {
            const now = await sandbox.read(rel)
            if (now.content !== after)
              throw new Error('O arquivo mudou depois da alteração; desfaça pela versão guardada.')
            await sandbox.overwrite(rel, before)
            return `${rel} voltou ao que era`
          },
        }
      },
    )
  }

  return {
    listar_pasta: tool({
      description: 'Lista arquivos e subpastas de uma pasta da biblioteca. Use "" para a raiz.',
      inputSchema: z.object({ caminho: caminho.default('') }),
      execute: ({ caminho }) =>
        run(
          'list',
          caminho || '(raiz)',
          () => sandbox.list(caminho),
          (r) => `${r.entries.length} itens`,
        ),
    }),
    ler_arquivo: tool({
      description: 'Lê um arquivo de texto da biblioteca (até 256 KB).',
      inputSchema: z.object({ caminho }),
      execute: ({ caminho }) =>
        run(
          'read',
          caminho,
          () => sandbox.read(caminho),
          (r) => kb(r.bytes) + (r.truncated ? ' · só o começo' : ''),
        ),
    }),
    buscar_texto: tool({
      description: 'Procura um texto nos arquivos (e nomes de arquivo) de uma pasta e das subpastas.',
      inputSchema: z.object({ texto: z.string(), pasta: caminho.default('') }),
      execute: ({ texto, pasta }) =>
        run(
          'search',
          `"${texto}" em ${pasta || 'toda a biblioteca'}`,
          () => sandbox.search(texto, pasta),
          (r) => `${r.hits.length} resultados`,
        ),
    }),
    criar_arquivo: tool({
      description:
        'Propõe criar um arquivo de texto novo (as pastas do caminho são criadas). Vira um cartão que o usuário aprova; falha se já existir.',
      inputSchema: z.object({ caminho, conteudo: z.string() }),
      execute: ({ caminho, conteudo }) =>
        run(
          'propose',
          caminho,
          async () => {
            const { path: rel } = await sandbox.checkCreate(caminho, conteudo)
            const lines = conteudo.split('\n')
            const what = noun(rel)
            return propose(
              {
                title: `Criar ${what}`,
                subtitle: folderOf(rel),
                action: `Criar ${what}`,
                preview: {
                  type: 'text',
                  path: rel,
                  content: lines.slice(0, PREVIEW_LINES).join('\n'),
                  moreLines: Math.max(0, lines.length - PREVIEW_LINES),
                },
                open: { type: 'library', path: rel },
              },
              async () => {
                await sandbox.create(rel, conteudo)
                return {
                  summary: `${cap(what)} ${FEMININE.has(what) ? 'criada' : 'criado'} em ${rel}`,
                  open: { type: 'library', path: rel },
                  undo: async () => {
                    await sandbox.remove(rel)
                    return `${rel} foi para a lixeira`
                  },
                }
              },
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    editar_trecho: tool({
      description:
        'Propõe trocar um trecho exato de um arquivo existente (aparece uma única vez; leia o arquivo antes). Vira um cartão com o antes e depois.',
      inputSchema: z.object({ caminho, procurar: z.string(), substituir: z.string() }),
      execute: ({ caminho, procurar, substituir }) =>
        run(
          'propose',
          caminho,
          async () => {
            const { path: rel, before, after } = await sandbox.checkEdit(caminho, procurar, substituir)
            return proposeEdit(rel, before, after, () => sandbox.edit(rel, procurar, substituir))
          },
          () => 'cartão para aprovar',
        ),
    }),
    substituir_arquivo: tool({
      description:
        'Propõe trocar todo o conteúdo de um arquivo existente. Vira um cartão com o antes e depois; a versão anterior fica guardada.',
      inputSchema: z.object({ caminho, conteudo: z.string() }),
      execute: ({ caminho, conteudo }) =>
        run(
          'propose',
          caminho,
          async () => {
            const { path: rel, before } = await sandbox.checkOverwrite(caminho, conteudo)
            return proposeEdit(rel, before, conteudo, () => sandbox.overwrite(rel, conteudo))
          },
          () => 'cartão para aprovar',
        ),
    }),
    criar_pasta: tool({
      description: 'Propõe criar uma pasta (e as pastas acima dela, se faltarem).',
      inputSchema: z.object({ caminho }),
      execute: ({ caminho }) =>
        run(
          'propose',
          caminho,
          async () => {
            const { path: rel } = await sandbox.checkFolder(caminho)
            return propose(
              {
                title: 'Criar pasta',
                action: 'Criar pasta',
                preview: { type: 'list', items: [{ label: rel }] },
                open: { type: 'library', path: rel },
              },
              async () => {
                await sandbox.makeFolder(rel)
                return {
                  summary: `Pasta criada: ${rel}`,
                  undo: async () => {
                    await sandbox.remove(rel)
                    return `${rel} foi para a lixeira`
                  },
                }
              },
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    mover: tool({
      description:
        'Propõe mover ou renomear um arquivo ou pasta dentro da biblioteca. Não sobrescreve o destino.',
      inputSchema: z.object({ de: caminho, para: caminho }),
      execute: ({ de, para }) =>
        run(
          'propose',
          `${de} → ${para}`,
          async () => {
            const m = await sandbox.checkMove(de, para)
            const renaming = folderOf(m.from) === folderOf(m.to)
            const title = renaming ? 'Renomear' : 'Mover'
            return propose(
              {
                title: `${title} ${m.isDir ? 'pasta' : 'arquivo'}`,
                action: title,
                preview: {
                  type: 'list',
                  items: [
                    { label: m.from, detail: 'de' },
                    { label: m.to, detail: 'para' },
                  ],
                },
                open: { type: 'library', path: m.to },
              },
              async () => {
                await sandbox.move(m.from, m.to)
                return {
                  summary: `${renaming ? 'Renomeado' : 'Movido'} para ${m.to}`,
                  open: { type: 'library', path: m.to },
                  undo: async () => {
                    await sandbox.move(m.to, m.from)
                    return `Voltou para ${m.from}`
                  },
                }
              },
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
    apagar: tool({
      description:
        'Propõe mandar arquivos ou pastas para a lixeira do sistema (um cartão só para todos). Só use quando o usuário pedir para apagar.',
      inputSchema: z.object({
        caminho: caminho.optional(),
        caminhos: z.array(caminho).max(50).optional().describe('Vários de uma vez, num cartão só.'),
      }),
      execute: ({ caminho, caminhos }) =>
        run(
          'propose',
          [caminho, ...(caminhos ?? [])].filter(Boolean).join(', '),
          async () => {
            const list = [...new Set([caminho, ...(caminhos ?? [])].filter((c): c is string => !!c))]
            if (list.length === 0) throw new Error('Informe o que apagar.')
            const found = await Promise.all(list.map((c) => sandbox.checkRemove(c)))
            const n = found.length
            const what = n === 1 ? (found[0].isDir ? 'pasta' : 'arquivo') : `${n} itens`
            return propose(
              {
                title: n === 1 ? `Apagar ${what}` : `Apagar ${what}`,
                subtitle: 'Vão para a lixeira do sistema',
                action: n === 1 ? 'Apagar' : `Apagar ${n} itens`,
                danger: true,
                preview: {
                  type: 'list',
                  items: found.map((f) => ({
                    label: f.path,
                    detail: f.isDir
                      ? 'pasta'
                      : `${kb(f.bytes)} · editado em ${new Date(f.modified).toLocaleDateString('pt-BR')}`,
                  })),
                },
              },
              async () => {
                for (const f of found) await sandbox.remove(f.path)
                return {
                  summary:
                    n === 1 ? `${found[0].path} foi para a lixeira` : `${n} itens foram para a lixeira`,
                }
              },
            )
          },
          () => 'cartão para aprovar',
        ),
    }),
  }
}
