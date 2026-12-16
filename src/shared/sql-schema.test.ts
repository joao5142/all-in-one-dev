import { describe, expect, it } from 'vitest'
import type { SchemaColumn } from './sql'
import { diffSchemas, schemaToDbml, type SchemaSnapshot, type SchemaTableFull } from './sql-schema'

const col = (name: string, type: string, extra: Partial<SchemaColumn> = {}): SchemaColumn => ({
  name,
  type,
  nullable: true,
  key: '',
  ref: null,
  default: null,
  ...extra,
})
const table = (
  name: string,
  columns: SchemaColumn[],
  indexes: SchemaTableFull['indexes'] = [],
): SchemaTableFull => ({
  name,
  kind: 'table',
  rows: null,
  columns,
  indexes,
})
const snap = (tables: SchemaTableFull[]): SchemaSnapshot => ({
  engine: 'postgres',
  database: 'x',
  tables,
  truncated: false,
})

describe('schemaToDbml', () => {
  it('gera tabelas, chaves e relações que existem', () => {
    const dbml = schemaToDbml(
      snap([
        table('clientes', [
          col('id', 'integer', { key: 'PK', nullable: false }),
          col('email', 'character varying(120)', { key: 'UQ' }),
        ]),
        table('pedidos', [
          col('id', 'integer', { key: 'PK', nullable: false }),
          col('cliente_id', 'integer', { key: 'FK', ref: 'clientes.id', nullable: false }),
          col('fora', 'integer', { key: 'FK', ref: 'outro_schema.tabela.id' }),
        ]),
        { ...table('vw', [col('a', 'int')]), kind: 'view' },
      ]),
    )
    expect(dbml).toContain('Table clientes {')
    expect(dbml).toContain('  id integer [pk]')
    expect(dbml).toContain('  email varchar(120) [unique]')
    expect(dbml).toContain('  cliente_id integer [not null]')
    expect(dbml).toContain('Ref: pedidos.cliente_id > clientes.id')
    expect(dbml).not.toContain('outro_schema')
    expect(dbml).not.toContain('Table vw')
  })

  it('põe aspas em nomes estranhos e não deixa quebrar o DBML', () => {
    const dbml = schemaToDbml(snap([table('itens do pedido', [col('valor "x"', 'numeric(10, 2)')])]))
    expect(dbml).toContain('Table "itens do pedido" {')
    expect(dbml).toContain('"valor x" numeric(10,2)')
    expect(dbml).not.toMatch(/\n\s*\}\s*\n\s*Ref:.*"/)
  })
})

describe('diffSchemas', () => {
  const base = snap([
    table(
      'pedidos',
      [col('id', 'integer', { key: 'PK', nullable: false }), col('total', 'numeric'), col('status', 'text')],
      [
        { name: 'pedidos_pkey', columns: ['id'], unique: true },
        { name: 'idx_status', columns: ['status'], unique: false },
      ],
    ),
    table('clientes', [col('id', 'integer')]),
    table('cupons', [col('id', 'integer')]),
  ])
  const target = snap([
    table(
      'pedidos',
      [
        col('id', 'bigint', { key: 'PK', nullable: false }),
        col('total', 'numeric', { nullable: false }),
        col('obs', 'text'),
      ],
      [{ name: 'pk_pedidos', columns: ['id'], unique: true }],
    ),
    table('clientes', [col('id', 'integer')]),
    table('log', [col('id', 'integer')]),
  ])

  it('acha tabela, coluna e índice faltando, a mais e diferentes', () => {
    const d = diffSchemas(base, target)
    const kinds = d.changes.map((c) => `${c.kind}:${c.table}${c.name ? '.' + c.name : ''}`)
    expect(kinds).toEqual(
      expect.arrayContaining([
        'column-changed:pedidos.id',
        'column-changed:pedidos.total',
        'column-missing:pedidos.status',
        'column-extra:pedidos.obs',
        'index-missing:pedidos.idx_status',
        'table-missing:cupons',
        'table-extra:log',
      ]),
    )
    // Índice com outro nome mas as mesmas colunas não é diferença.
    expect(kinds.some((k) => k.includes('pkey') || k.includes('pk_pedidos'))).toBe(false)
    expect(d.changes.find((c) => c.name === 'id')?.detail).toBe('tipo integer → bigint')
    expect(d.changes.find((c) => c.name === 'total')?.detail).toBe('passou a ser obrigatória')
    expect(d.same).toBe(1)
  })

  it('iguais: nenhuma diferença', () => {
    expect(diffSchemas(base, base)).toEqual({ changes: [], same: 3 })
  })
})
