import type { SqlEngine } from '../../../shared/sql'
import { SNAPSHOT_MAX_TABLES, type SchemaSnapshot, type SchemaTableFull } from '../../../shared/sql-schema'
import type { SqlDriver } from './sql-driver'

/**
 * Lê tabelas, colunas e índices do banco inteiro, uma tabela por vez (a sessão
 * é uma conexão só). Para no limite de tabelas e avisa que ficou incompleto.
 */
export async function snapshotSchema(
  driver: SqlDriver,
  engine: SqlEngine,
  database: string,
): Promise<SchemaSnapshot> {
  const all = await driver.tables()
  const list = all.slice(0, SNAPSHOT_MAX_TABLES)
  const tables: SchemaTableFull[] = []
  for (const t of list) {
    const columns = await driver.columns(t.name)
    const indexes = t.kind === 'table' ? await driver.indexes(t.name) : []
    tables.push({ ...t, columns, indexes })
  }
  return { engine, database, tables, truncated: all.length > list.length }
}
