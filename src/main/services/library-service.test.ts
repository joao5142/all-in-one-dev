import { mkdtemp, rm, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LibraryService } from './library-service'

describe('LibraryService', () => {
  let root: string
  let lib: LibraryService

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'devsuite-'))
    lib = new LibraryService(root)
    await lib.ensureStructure()
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('cria subpastas aninhadas e arquivos dentro delas', async () => {
    const projetos = await lib.create('notas', '', 'Projetos', 'folder')
    const api = await lib.create('notas', projetos, 'API', 'folder')
    const note = await lib.create('notas', api, 'ideias.md', 'file', '# Ideias')

    expect(note).toBe('Projetos/API/ideias.md')
    const tree = await lib.tree('notas')
    expect(tree.children?.[0].name).toBe('Projetos')
    expect(tree.children?.[0].children?.[0].children?.[0].name).toBe('ideias.md')
  })

  it('gera nome único quando já existe', async () => {
    await lib.create('notas', '', 'a.md', 'file')
    const second = await lib.create('notas', '', 'a.md', 'file')
    expect(second).toBe('a (2).md')
  })

  it('move arquivo para outra pasta e impede mover pasta para dentro dela mesma', async () => {
    const pasta = await lib.create('codigo', '', 'SQL', 'folder')
    const sub = await lib.create('codigo', pasta, 'Relatórios', 'folder')
    const file = await lib.create('codigo', '', 'consulta.sql', 'file', 'select 1')

    const moved = await lib.move('codigo', file, sub)
    expect(moved).toBe('SQL/Relatórios/consulta.sql')
    expect(await lib.read('codigo', moved)).toBe('select 1')
    await expect(lib.move('codigo', pasta, sub)).rejects.toThrow(/dentro dela mesma/)
  })

  it('renomeia e recusa nomes inválidos', async () => {
    const file = await lib.create('notas', '', 'velho.md', 'file')
    expect(await lib.rename('notas', file, 'novo.md')).toBe('novo.md')
    await expect(lib.rename('notas', 'novo.md', 'a/b.md')).rejects.toThrow()
  })

  it('nunca resolve caminhos fora da área', () => {
    expect(() => lib.resolve('notas', '../Codigo/x.sql')).toThrow(/fora da biblioteca/)
    expect(() => lib.resolve('notas', '../../etc/passwd')).toThrow()
  })

  it('scan usa o nome do arquivo como título e lê as tags do front matter', async () => {
    await lib.write(
      'notas',
      'Banco/Consultas úteis.md',
      '---\ntags: [sql, banco]\n---\n# Consultas\n\nGROUP BY',
    )
    const [entry] = await lib.scan('notas', ['md'])
    expect(entry.title).toBe('Consultas úteis')
    expect(entry.excerpt).toContain('GROUP BY')
    expect(entry.tags).toEqual(['sql', 'banco'])
    expect(await readFile(path.join(root, 'Notas', 'Banco', 'Consultas úteis.md'), 'utf8')).toContain(
      'GROUP BY',
    )
  })
})
