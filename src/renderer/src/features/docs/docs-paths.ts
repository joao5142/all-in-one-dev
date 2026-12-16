/** Caminhos dos docs: o que é doc, pastas reservadas e listagem. */
import { ATTACHMENTS_FOLDER, TEMPLATES_FOLDER } from '@shared/docs'
import { type LibraryNode } from '@shared/library'

export const AREA = 'docs'

export const AUTOSAVE_MS = 600

export const isDoc = (path: string): boolean => /\.md$/i.test(path)

/** Pastas reservadas: modelos do usuário e imagens não são documentos. */
export const reserved = (path: string): boolean =>
  path === TEMPLATES_FOLDER ||
  path.startsWith(TEMPLATES_FOLDER + '/') ||
  path.split('/').includes(ATTACHMENTS_FOLDER)

export function flatten(node: LibraryNode | undefined, out: string[] = []): string[] {
  for (const c of node?.children ?? []) {
    if (c.kind === 'file') out.push(c.path)
    else flatten(c, out)
  }
  return out
}

export function foldersOf(node: LibraryNode | undefined, out: string[] = []): string[] {
  for (const c of node?.children ?? []) {
    if (c.kind !== 'folder') continue
    out.push(c.path)
    foldersOf(c, out)
  }
  return out
}
