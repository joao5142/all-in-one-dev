import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '@shared/library'
import { matches } from '@/lib/search'
import { collectTags, filterNotes, noteKind } from './notes-logic'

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

  it('inclui notas de subpastas', () => {
    expect(filterNotes(entries, 'Projetos', '', null, matches).map((e) => e.path)).toEqual([
      'Projetos/API/ideias.md',
      'Projetos/roadmap.md',
    ])
    expect(filterNotes(entries, '', '', null, matches)).toHaveLength(3)
  })

  it('filtra por texto e por tag', () => {
    expect(filterNotes(entries, '', 'parser', null, matches)).toHaveLength(1)
    expect(filterNotes(entries, '', '', 'sql', matches)[0].path).toBe('Banco/consultas.sql')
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
})
