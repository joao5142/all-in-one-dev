import { parentOf, type LibraryNode } from '@shared/library'

export interface TreeView {
  /** Caminhos à mostra, com a quantidade de arquivos à mostra dentro de cada pasta. */
  counts: Map<string, number>
  /** Arquivos à mostra. */
  files: Set<string>
}

/** O que aparece na árvore: os arquivos que passam no filtro e, numa busca, só as pastas que têm algum. */
export function treeView(
  root: LibraryNode | undefined,
  show: (node: LibraryNode) => boolean,
  only: ReadonlySet<string> | null,
  /** Aparece, mas não entra na conta da pasta (as imagens, numa pasta de notas). */
  uncounted?: (name: string) => boolean,
): TreeView {
  const view: TreeView = { counts: new Map(), files: new Set() }
  const walk = (node: LibraryNode): number => {
    let count = 0
    for (const child of node.children ?? []) {
      if (!show(child)) continue
      if (child.kind === 'folder') count += walk(child)
      else if (!only || only.has(child.path)) {
        view.files.add(child.path)
        if (!uncounted?.(child.name)) count++
      }
    }
    if (count || !only) view.counts.set(node.path, count)
    return count
  }
  if (root) walk(root)
  return view
}

/** Pastas acima de um caminho, da raiz para dentro: "a/b/c.md" → ["a", "a/b"]. */
export function ancestorsOf(path: string): string[] {
  const list: string[] = []
  for (let folder = parentOf(path); folder; folder = parentOf(folder)) list.unshift(folder)
  return list
}

/** Todas as pastas à mostra, para o "Mover para". */
export function foldersIn(root: LibraryNode | undefined, show: (node: LibraryNode) => boolean): string[] {
  const list: string[] = []
  const walk = (node: LibraryNode): void => {
    for (const child of node.children ?? [])
      if (child.kind === 'folder' && show(child)) {
        list.push(child.path)
        walk(child)
      }
  }
  if (root) walk(root)
  return list
}

/** Dá para mover para lá? Não para onde já está, nem uma pasta para dentro dela mesma. */
export const canMove = (path: string, target: string): boolean =>
  parentOf(path) !== target && target !== path && !target.startsWith(path + '/')
