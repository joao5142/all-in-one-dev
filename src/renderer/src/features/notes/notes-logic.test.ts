import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '@shared/library'
import { matches } from '@/lib/search'
import { collectTags, filterNotes, noteDate, noteKind, noteLabel, guessNoteType } from './notes-logic'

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

describe('guessNoteType', () => {
  it('anotação continua texto, mesmo com comando, lista ou "nome: valor"', () => {
    for (const note of [
      '',
      'Contato: Ana\nE-mail: ana@x.com\nFone: 11 5555-0142',
      'Para subir:\ndocker compose up -d\n\nDepois avisar a equipe do suporte.\nEles testam na terça.',
      '[ ] comprar pão\n[ ] pagar a conta',
      '- um\n- dois\n**importante**',
      'Import do banco: let me see (depois) = ok\nPedir return para o João',
    ])
      expect(guessNoteType(note), note).toBe('text')
  })
  it('reconhece código', () => {
    expect(guessNoteType('-- let it (be)\nSET NAMES utf8mb4;\nINSERT INTO a (b)\nVALUES (1);')).toBe('sql')
    expect(
      guessNoteType('Pedidos do mês\n\nSELECT *\nFROM pedidos p\nWHERE p.ano = 2026\nORDER BY p.id'),
    ).toBe('sql')
    expect(guessNoteType('git pull\nnpm ci\nnpm run build\n')).toBe('shell')
    expect(guessNoteType('{ "a": 1 }')).toBe('json')
    expect(guessNoteType('services:\n  web:\n    image: nginx\n')).toBe('yaml')
    expect(guessNoteType('const a = () => {\n  return 1;\n};')).toBe('javascript')
  })
})
