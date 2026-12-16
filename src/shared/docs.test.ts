import { describe, expect, it } from 'vitest'
import {
  fileNameFor,
  fillTemplate,
  imagesIn,
  insertMissingSections,
  legacyToMarkdown,
  parseDoc,
  sectionKey,
  sectionsOf,
  serializeDoc,
  structureOf,
  templateBody,
} from './docs'

const TEMPLATE = `# ADR: {{title}}

| Autor | {{author}} |

## 1. Contexto

Descreva o contexto.

## 2. Decisão

Decidimos por {{title}} em {{date}}.

## 3. Consequências

- (+) ...
`

describe('cabeçalho do documento', () => {
  it('lê e grava os campos, preservando o que não conhece', () => {
    const text = `---\ntipo: ADR\nstatus: Approved\nautor: João: o dev\ncriado: 2026-12-10\ntags: [fila, sqs]\nid: doc_1\n---\n# Oi\n`
    const { meta, body } = parseDoc(text)
    expect(meta).toMatchObject({
      type: 'ADR',
      status: 'Approved',
      author: 'João: o dev',
      created: '2026-12-10',
      tags: ['fila', 'sqs'],
      extra: ['id: doc_1'],
    })
    expect(body).toBe('# Oi\n')
    expect(serializeDoc(meta, body)).toBe(text)
  })

  it('arquivo sem cabeçalho é um documento livre em rascunho', () => {
    const { meta, body } = parseDoc('# Só texto')
    expect(meta.type).toBe('')
    expect(meta.status).toBe('Draft')
    expect(body).toBe('# Só texto')
  })

  it('status desconhecido vira rascunho', () => {
    expect(parseDoc('---\nstatus: Qualquer\n---\n').meta.status).toBe('Draft')
  })
})

describe('modelos', () => {
  it('preenche os campos em inglês e português', () => {
    const now = new Date(2026, 11, 14, 9, 5)
    expect(fillTemplate('{{title}} {{ autor }} {{date}} {{datetime}} {{x}}', 'T', 'A', now)).toBe(
      'T A 2026-12-14 2026-12-14 09:05 {{x}}',
    )
  })

  it('tira o cabeçalho próprio do modelo', () => {
    expect(templateBody('---\ntitle: x\n---\n\n# Nota')).toBe('# Nota')
  })
})

describe('estrutura', () => {
  it('compara títulos sem numeração, emoji ou acento', () => {
    expect(sectionKey('3. Consequências')).toBe(sectionKey('Consequencias'))
    expect(sectionKey('🎯 Decisão')).toBe('decisao')
  })

  it('ignora "##" dentro de bloco de código', () => {
    const s = sectionsOf('## A\n\n```md\n## não é seção\n```\n\n## B\ntexto')
    expect(s.map((x) => x.title)).toEqual(['A', 'B'])
    expect(s[0].body).toContain('não é seção')
  })

  it('separa preenchida, ainda com o texto do modelo e faltando', () => {
    const body = fillTemplate(templateBody(TEMPLATE), 'Fila SQS', 'João')
      .replace('Descreva o contexto.', 'O gateway estoura o tempo limite.')
      .replace(/## 3\. Consequências[\s\S]*$/, '## Extra\n\nalgo\n')
    const s = structureOf(TEMPLATE, body)
    expect(s.items.map((i) => i.state)).toEqual(['filled', 'empty', 'missing'])
    expect(s.filled).toBe(1)
    expect(s.others.map((o) => o.title)).toEqual(['Extra'])
  })

  it('insere a seção que falta depois da anterior do modelo', () => {
    const body = '# ADR\n\n## Contexto\n\nc\n\n## Consequências\n\nz\n'
    const next = insertMissingSections(TEMPLATE, body, 'T', 'A')
    expect(sectionsOf(next).map((s) => s.title)).toEqual(['Contexto', '2. Decisão', 'Consequências'])
    expect(next).toContain('Decidimos por T em ')
    // Não duplica quando já está completo.
    expect(insertMissingSections(TEMPLATE, next, 'T', 'A')).toBe(next)
  })

  it('sem nenhuma seção anterior, insere no fim', () => {
    const next = insertMissingSections('## A\n\na\n', '# Doc\n\ntexto\n', 'T', 'A')
    expect(next).toBe('# Doc\n\ntexto\n\n## A\n\na\n')
  })
})

describe('imagens', () => {
  it('lista as imagens locais citadas, sem repetir', () => {
    const md =
      '![a](anexos/a.png) ![b](<anexos/b c.png>) ![[d.png|300]] ![e](https://x/y.png) ![a](anexos/a.png)'
    expect(imagesIn(md)).toEqual(['anexos/a.png', 'anexos/b c.png', 'd.png'])
  })
})

describe('Tech Lead Docs', () => {
  it('gera nome de arquivo válido', () => {
    expect(fileNameFor('ADR: Fila/SQS?')).toBe('ADR - Fila-SQS')
    expect(fileNameFor('Queda do portal em 02/12')).toBe('Queda do portal em 02-12')
    expect(fileNameFor('  ...  ')).toBe('Sem título')
  })

  it('converte o JSON antigo e aponta os anexos para o lugar novo', () => {
    const { name, content } = legacyToMarkdown(
      {
        id: 'doc_1',
        type: 'ADR',
        title: 'Fila SQS',
        author: 'João',
        tags: ['fila'],
        status: 'Approved',
        content: '# Fila\n\n![t](attachment://tela 1.png)\n',
        createdAt: '2026-05-02T12:00:00.000Z',
      },
      { 'tela 1.png': 'anexos/tela 1.png' },
    )
    expect(name).toBe('Fila SQS.md')
    const { meta, body } = parseDoc(content)
    expect(meta).toMatchObject({ type: 'ADR', status: 'Approved', author: 'João', created: '2026-05-02' })
    expect(meta.extra).toEqual(['id: doc_1'])
    expect(body).toContain('![t](<anexos/tela 1.png>)')
  })
})
