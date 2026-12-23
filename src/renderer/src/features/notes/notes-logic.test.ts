import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '@shared/library'
import { matches } from '@/lib/search'
import { collectTags, filterNotes, noteDate, noteKind, noteLabel } from './notes-logic'

const entry = (path: string, tags: string[] = [], text = ''): LibraryEntry => ({
  path,
  name: path.split('/').pop()!,
  mtime: 0,
  title: path,
  tags,
  excerpt: '',
  text,
})

describe('notes-logic', () => {
  const entries = [
    entry('Projetos/API/ideias.md', ['api'], 'refatorar parser'),
    entry('Projetos/roadmap.md', ['plano']),
    entry('Banco/consultas.sql', ['sql'], 'select'),
  ]

  it('filtra por texto e por tag', () => {
    expect(filterNotes(entries, 'parser', null, matches)).toHaveLength(1)
    expect(filterNotes(entries, '', 'sql', matches)[0].path).toBe('Banco/consultas.sql')
  })

  it('reconhece o tipo pela extensão e conta tags', () => {
    expect(noteKind('a.md')).toBe('markdown')
    expect(noteKind('a.sql')).toBe('code')
    expect(collectTags(entries)).toEqual([
      ['api', 1],
      ['plano', 1],
      ['sql', 1],
    ])
  })

  it('mostra o nome sem extensão e a data curta', () => {
    expect(noteLabel('Checklist de deploy.md')).toBe('Checklist de deploy')
    expect(noteLabel('consulta.sql')).toBe('consulta.sql')
    const now = new Date(2026, 11, 23, 15)
    expect(noteDate(new Date(2026, 11, 23, 9, 5).getTime(), now)).toBe('09:05')
    expect(noteDate(new Date(2026, 11, 22, 23).getTime(), now)).toBe('ontem')
    expect(noteDate(new Date(2026, 11, 3).getTime(), now)).toBe('3 dez')
    expect(noteDate(new Date(2025, 10, 3).getTime(), now)).toBe('nov 2025')
  })
})
