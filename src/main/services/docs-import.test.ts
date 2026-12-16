import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseDoc } from '../../shared/docs'
import { importLegacyDocs } from './docs-import'
import { LibraryService } from './library-service'

let tmp: string
let source: string
let library: LibraryService

const legacy = (id: string, extra: object = {}) =>
  JSON.stringify({
    id,
    type: 'ADR',
    title: `Doc ${id}`,
    author: 'João',
    tags: ['a'],
    status: 'Review',
    content: `# Doc ${id}\n\n![tela](attachment://tela 1.png)\n`,
    createdAt: '2026-05-02T12:00:00.000Z',
    ...extra,
  })

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'docs-import-'))
  source = path.join(tmp, 'TechLeadDocs')
  library = new LibraryService(path.join(tmp, 'Dev Suite'))
  await library.ensureStructure()
  await fs.mkdir(path.join(source, 'Acme'), { recursive: true })
  await fs.mkdir(path.join(source, '.attachments', 'doc_1'), { recursive: true })
  await fs.writeFile(path.join(source, '.attachments', 'doc_1', 'tela 1.png'), 'png')
  await fs.writeFile(path.join(source, 'Acme', 'doc_1.json'), legacy('doc_1'))
  await fs.writeFile(
    path.join(source, 'doc_2.json'),
    legacy('doc_2', { type: 'CUSTOM:meu', content: 'livre' }),
  )
  await fs.writeFile(path.join(source, 'quebrado.json'), '{ não é json')
})

afterEach(async () => {
  await fs.rm(tmp, { recursive: true, force: true })
})

describe('importar do Tech Lead Docs', () => {
  it('converte documentos, pastas, anexos e modelos, sem mexer na origem', async () => {
    const types = path.join(tmp, 'custom-types.json')
    await fs.writeFile(types, JSON.stringify([{ key: 'meu', name: 'Meu modelo', template: '# {{title}}\n' }]))
    const before = await fs.readdir(source, { recursive: true })

    const r = await importLegacyDocs(library, source, types)
    expect(r).toMatchObject({ imported: 2, skipped: 0, images: 1, templates: 1 })
    expect(r.failed).toHaveLength(1)

    const doc1 = parseDoc(await library.read('docs', 'Acme/Doc doc_1.md'))
    expect(doc1.meta).toMatchObject({ type: 'ADR', status: 'Review', author: 'João', created: '2026-05-02' })
    expect(doc1.body).toContain('![tela](<anexos/tela 1.png>)')
    expect(await fs.readFile(library.resolve('docs', 'Acme/anexos/tela 1.png'), 'utf8')).toBe('png')
    expect(parseDoc(await library.read('docs', 'Doc doc_2.md')).meta.type).toBe('CUSTOM:Meu modelo')
    expect(await library.read('docs', 'Modelos/Meu modelo.md')).toBe('# {{title}}\n')
    expect(await fs.readdir(source, { recursive: true })).toEqual(before)
  })

  it('importar de novo não duplica', async () => {
    await importLegacyDocs(library, source)
    const again = await importLegacyDocs(library, source)
    expect(again).toMatchObject({ imported: 0, skipped: 2, images: 0 })
  })
})
