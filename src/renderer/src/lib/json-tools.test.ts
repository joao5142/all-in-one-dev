import { describe, expect, it } from 'vitest'
import {
  analyzeStructure,
  buildJsonSchema,
  buildTypeScript,
  diffJson,
  parseJsonLoose,
  removeNulls,
  sortKeys,
  toCsv,
  toYaml,
} from './json-tools'

describe('json-tools', () => {
  it('aceita JSON no estilo JavaScript', () => {
    const r = parseJsonLoose("{ id: 1, nome: 'Ana', // comentário\n tags: ['a',], }")
    expect(r.ok && r.tolerant).toBe(true)
    expect(r.ok && r.data).toEqual({ id: 1, nome: 'Ana', tags: ['a'] })
    expect(parseJsonLoose('{').ok).toBe(false)
  })

  it('ordena chaves e remove nulls', () => {
    expect(Object.keys(sortKeys({ b: 1, a: 2 }) as object)).toEqual(['a', 'b'])
    expect(removeNulls({ a: null, b: [1, null] })).toEqual({ b: [1] })
  })

  it('converte para YAML e CSV', () => {
    expect(toYaml({ a: 1, b: { c: 'x' } })).toBe('a: 1\nb:\n  c: x')
    expect(toCsv([{ a: 1, b: 'x,y' }, { a: 2 }])).toBe('a,b\n1,"x,y"\n2,')
    expect(() => toCsv({ a: 1 })).toThrow()
  })

  it('gera TypeScript marcando campos opcionais', () => {
    const ts = buildTypeScript([{ id: 1, nome: 'a' }, { id: 2 }])
    expect(ts).toContain('id: number')
    expect(ts).toContain('nome?: string')
  })

  it('gera JSON Schema com required', () => {
    const schema = buildJsonSchema({ id: 1, itens: [{ sku: 'x' }] }) as {
      required: string[]
      properties: Record<string, unknown>
    }
    expect(schema.required).toEqual(['id', 'itens'])
    expect(schema.properties.itens).toMatchObject({ type: 'array', items: { type: 'object' } })
  })

  it('compara estruturalmente', () => {
    const diffs = diffJson({ a: 1, b: [1, 2], c: 'x' }, { a: 2, b: [1], d: true })
    expect(diffs.map((d) => `${d.kind}:${d.path}`)).toEqual([
      'changed:a',
      'removed:b[1]',
      'removed:c',
      'added:d',
    ])
  })

  it('conta tipos e profundidade', () => {
    const stats = analyzeStructure({ a: [1, { b: null }] })
    expect(stats.depth).toBe(4)
    expect(stats.types.null).toBe(1)
  })
})
