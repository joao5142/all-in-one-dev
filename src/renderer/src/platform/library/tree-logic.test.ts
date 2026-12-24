import { describe, expect, it } from 'vitest'
import type { LibraryNode } from '@shared/library'
import { ancestorsOf, canMove, foldersIn, treeView } from './tree-logic'

const file = (path: string): LibraryNode => ({
  kind: 'file',
  path,
  name: path.split('/').pop()!,
  mtime: 0,
  size: 0,
})
const folder = (path: string, children: LibraryNode[]): LibraryNode => ({
  kind: 'folder', path, name: path.split('/').pop()!, mtime: 0, size: 0, children,
}) // prettier-ignore

const root = folder('', [
  folder('Coopanest', [folder('Coopanest/Seeds', [file('Coopanest/Seeds/a.md')]), file('Coopanest/b.md')]),
  folder('Teste', []),
  folder('Fotos', [file('Fotos/x.png')]),
  file('solta.md'),
])
const md = (n: LibraryNode) => (n.kind === 'folder' ? n.path !== 'Fotos' : n.name.endsWith('.md'))

describe('árvore de pastas', () => {
  it('mostra a imagem sem contar', () => {
    const isImage = (n: string) => n.endsWith('.png')
    const { counts, files } = treeView(root, () => true, null, isImage)
    expect([...files].some(isImage)).toBe(true)
    expect(counts.get('')).toBe([...files].filter((f) => !isImage(f)).length)
  })

  it('conta o que há dentro, com as subpastas, e mostra pasta vazia', () => {
    const { counts, files } = treeView(root, md, null)
    expect(Object.fromEntries(counts)).toEqual({ '': 3, Coopanest: 2, 'Coopanest/Seeds': 1, Teste: 0 })
    expect(files.has('Fotos/x.png')).toBe(false)
  })

  it('na busca, só ficam as pastas com resultado', () => {
    const { counts, files } = treeView(root, md, new Set(['Coopanest/Seeds/a.md', 'Fotos/x.png']))
    expect([...counts.keys()].sort()).toEqual(['', 'Coopanest', 'Coopanest/Seeds'])
    expect([...files]).toEqual(['Coopanest/Seeds/a.md'])
  })

  it('caminhos: pastas acima, destinos e o que não pode', () => {
    expect(ancestorsOf('a/b/c.md')).toEqual(['a', 'a/b'])
    expect(ancestorsOf('c.md')).toEqual([])
    expect(foldersIn(root, md)).toEqual(['Coopanest', 'Coopanest/Seeds', 'Teste'])
    expect(canMove('Coopanest', 'Coopanest/Seeds')).toBe(false)
    expect(canMove('Coopanest/b.md', 'Coopanest')).toBe(false)
    expect(canMove('Coopanest/b.md', '')).toBe(true)
    expect(canMove('Teste', 'Teste2')).toBe(true)
  })
})
