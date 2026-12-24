import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: {} }))
vi.mock('./library-store', () => ({ useLibrary: {} }))
const { imageFolderFor, pastedName, pastedLabel } = await import('./images')

describe('imagens das notas', () => {
  it('guarda onde o cofre já guarda; sem nenhuma, em anexos ao lado da nota', () => {
    const files = [
      'programmer/Images/a.png',
      'programmer/Images/b.PNG',
      'programmer/Mobile/c.png',
      'others/Fotos/d.jpg',
      'others/Fotos/e.jpg',
      'others/Fotos/f.jpg',
      'programmer/Mobile/Build.md',
    ]
    expect(imageFolderFor('programmer/Mobile/Build.md', files)).toBe('programmer/Images')
    expect(imageFolderFor('novo/Mobile/Build.md', files)).toBe('novo/Mobile/anexos')
    expect(imageFolderFor('Build.md', [])).toBe('anexos')
    // Cofre que guarda tudo na raiz (o padrão do Obsidian).
    expect(imageFolderFor('v/x/Nota.md', ['v/a.png'])).toBe('v')
  })
  it('dá ao print o nome que o Obsidian daria', () => {
    const now = new Date(2026, 11, 3, 9, 5, 7)
    expect(pastedName({ name: 'image.png', type: 'image/png' }, now)).toBe('Pasted image 20261203090507.png')
    expect(pastedName({ name: '', type: 'image/jpeg' }, now)).toBe('Pasted image 20261203090507.jpg')
  })
})

describe('pastedLabel', () => {
  it('mostra a data do print e deixa os outros nomes como estão', () => {
    expect(pastedLabel('Pasted image 20261223233245.png')).toBe('Print 23/12/2026 23:32')
    expect(pastedLabel('logo.png')).toBeUndefined()
  })
})
