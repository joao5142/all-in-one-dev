import { describe, expect, it } from 'vitest'
import { diagramTitle, parseDiagram, serializeDiagram } from './diagram-file'

describe('diagram-file', () => {
  it('ida e volta do formato salvo', () => {
    const snapshot = {
      tables: [{ id: 't1', name: 'usuarios', columns: [] }],
      relationships: [],
      groups: [],
      mode: 'dbml' as const,
    }
    expect(parseDiagram(serializeDiagram(snapshot))).toEqual(snapshot)
  })

  it('recusa arquivos que não são diagramas', () => {
    expect(() => parseDiagram('{"a":1}')).toThrow(/não é um diagrama/)
  })

  it('tira a extensão do nome', () => {
    expect(diagramTitle('loja.sqldraw.json')).toBe('loja')
    expect(diagramTitle('antigo.json')).toBe('antigo')
  })
})
