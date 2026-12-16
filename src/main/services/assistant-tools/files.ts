import { tool, type ToolSet } from 'ai'
import { z } from 'zod'
import { kb, caminho, type ToolContext } from './context'

/** Arquivos da biblioteca, sempre pela cerca (AssistantSandbox). */
export function fileTools(ctx: ToolContext): ToolSet {
  const { sandbox, run } = ctx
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
      description: 'Cria um arquivo de texto novo (as pastas do caminho são criadas). Falha se já existir.',
      inputSchema: z.object({ caminho, conteudo: z.string() }),
      execute: ({ caminho, conteudo }) =>
        run(
          'create',
          caminho,
          () => sandbox.create(caminho, conteudo),
          (r) => `criado · ${kb(r.bytes)}`,
        ),
    }),
    editar_trecho: tool({
      description:
        'Troca um trecho exato de um arquivo existente. O trecho precisa aparecer uma única vez; leia o arquivo antes.',
      inputSchema: z.object({ caminho, procurar: z.string(), substituir: z.string() }),
      execute: ({ caminho, procurar, substituir }) =>
        run(
          'edit',
          caminho,
          () => sandbox.edit(caminho, procurar, substituir),
          () => 'trecho alterado',
        ),
    }),
    substituir_arquivo: tool({
      description: 'Troca todo o conteúdo de um arquivo existente. A versão anterior fica guardada pelo app.',
      inputSchema: z.object({ caminho, conteudo: z.string() }),
      execute: ({ caminho, conteudo }) =>
        run(
          'edit',
          caminho,
          () => sandbox.overwrite(caminho, conteudo),
          (r) => `substituído · ${kb(r.bytes)}`,
        ),
    }),
    criar_pasta: tool({
      description: 'Cria uma pasta (e as pastas acima dela, se faltarem).',
      inputSchema: z.object({ caminho }),
      execute: ({ caminho }) =>
        run(
          'create',
          caminho,
          () => sandbox.makeFolder(caminho),
          () => 'pasta criada',
        ),
    }),
    mover: tool({
      description: 'Move ou renomeia um arquivo ou pasta dentro da biblioteca. Não sobrescreve o destino.',
      inputSchema: z.object({ de: caminho, para: caminho }),
      execute: ({ de, para }) =>
        run(
          'move',
          `${de} → ${para}`,
          () => sandbox.move(de, para),
          () => 'movido',
        ),
    }),
    apagar: tool({
      description:
        'Manda um arquivo ou pasta para a lixeira do sistema. Só use quando o usuário pedir para apagar.',
      inputSchema: z.object({ caminho }),
      execute: ({ caminho }) =>
        run(
          'delete',
          caminho,
          () => sandbox.remove(caminho),
          () => 'enviado para a lixeira',
        ),
    }),
  }
}
