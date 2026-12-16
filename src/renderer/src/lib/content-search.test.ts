import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '@shared/library'
import { searchContent } from './content-search'

const entry = (path: string, title: string, text: string): LibraryEntry => ({
  path,
  name: path.split('/').pop()!,
  mtime: 0,
  title,
  tags: [],
  excerpt: text.slice(0, 80),
  text,
})

describe('busca no conteúdo', () => {
  const sources = [
    {
      area: 'notas' as const,
      entries: [entry('a.md', 'Reunião', 'Decidimos a migração do banco em março.')],
    },
    {
      area: 'sql' as const,
      entries: [entry('loja/pedidos.sql', 'pedidos', 'SELECT status, COUNT(*) FROM pedidos GROUP BY status')],
    },
    { area: 'wiki' as const, entries: [entry('Migração.md', 'Migração', 'Passo a passo da migracao.')] },
  ]

  it('acha sem acento e com todas as palavras, título primeiro', () => {
    const hits = searchContent(sources, 'migracao')
    expect(hits.map((h) => h.path)).toEqual(['Migração.md', 'a.md'])
    expect(hits[1].snippet).toContain('migração do banco')
    expect(searchContent(sources, 'group status').map((h) => h.area)).toEqual(['sql'])
    expect(searchContent(sources, 'migracao pedidos')).toEqual([])
  })

  it('consulta curta não busca', () => {
    expect(searchContent(sources, 'mi')).toEqual([])
  })
})
