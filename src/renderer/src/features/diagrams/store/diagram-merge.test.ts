import { describe, expect, it } from 'vitest'
import type { Relationship, Table } from '../types'
import { mergeImport, reconcileColumnFKs } from './diagram-merge'

const col = (id: string, name: string, constraints: Table['columns'][number]['constraints'] = []) => ({
  id,
  name,
  type: 'int',
  constraints,
})

describe('mesclar importação no diagrama', () => {
  it('tabela nova entra; tabela de mesmo nome (sem diferenciar maiúsculas) é mesclada', () => {
    const current = {
      tables: [{ id: 'a', name: 'Clientes', columns: [col('a1', 'id', ['PK'])], position: { x: 0, y: 0 } }],
      relationships: [] as Relationship[],
    }
    const parsed = {
      tables: [
        { id: 'x', name: 'clientes', columns: [col('x1', 'id', ['PK']), col('x2', 'email')] },
        { id: 'y', name: 'pedidos', columns: [col('y1', 'id', ['PK']), col('y2', 'cliente_id')] },
      ],
      relationships: [
        {
          id: 'r',
          sourceTableId: 'y',
          sourceColumnId: 'y2',
          targetTableId: 'x',
          targetColumnId: 'x1',
          type: 'many-to-one' as const,
        },
      ],
    }
    const out = mergeImport(current, parsed)
    expect(out.newTableCount).toBe(1)
    expect(out.mergedTableCount).toBe(1)
    expect(out.tables).toHaveLength(2)
    const clientes = out.tables.find((t) => t.name === 'Clientes')!
    expect(clientes.id).toBe('a') // mantém a tabela que já estava no diagrama
    expect(clientes.columns.map((c) => c.name)).toEqual(['id', 'email'])
    // a relação aponta para a tabela que ficou, não para a importada
    expect(out.relationships).toHaveLength(1)
    expect(out.relationships[0]!.targetTableId).toBe('a')
    // a tabela nova ganha um lugar no canvas
    expect(out.tables.find((t) => t.name === 'pedidos')!.position).toBeDefined()
  })

  it('a chave estrangeira da coluna segue as relações', () => {
    const tables: Table[] = [
      { id: 'c', name: 'clientes', columns: [col('c1', 'id', ['PK'])] },
      { id: 'p', name: 'pedidos', columns: [col('p1', 'id', ['PK']), col('p2', 'cliente_id')] },
    ]
    const rel: Relationship = {
      id: 'r',
      sourceTableId: 'p',
      sourceColumnId: 'p2',
      targetTableId: 'c',
      targetColumnId: 'c1',
      type: 'many-to-one',
    }
    const withFk = reconcileColumnFKs(tables, [rel])
    const fk = withFk.find((t) => t.id === 'p')!.columns.find((c) => c.id === 'p2')!
    expect(fk.constraints).toContain('FK')
    expect(fk.referencesTable).toBe('clientes')
    // o lado referenciado (a PK de clientes) nunca vira FK
    expect(withFk.find((t) => t.id === 'c')!.columns[0]!.constraints).not.toContain('FK')
    // FK marcada à mão numa coluna sem relação continua como está
    const manual = reconcileColumnFKs(withFk, [])
    expect(manual.find((t) => t.id === 'p')!.columns.find((c) => c.id === 'p2')!.constraints).toContain('FK')
  })
})
