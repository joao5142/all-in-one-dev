import type { Table, Column, Relationship } from '../types'

export function parseDbml(dbml: string): { tables: Table[]; relationships: Relationship[] } {
  const tables: Table[] = []
  const relationships: Relationship[] = []
  const tableIdMap = new Map<string, string>()

  const tableRegex = /Table\s+[`"]?(\w+)[`"]?\s*\{([\s\S]*?)\}/g
  let tableMatch
  let tableIndex = 0

  while ((tableMatch = tableRegex.exec(dbml)) !== null) {
    const tableName = tableMatch[1]
    const tableContent = tableMatch[2]
    const tableId = `table-${tableIndex++}`
    tableIdMap.set(tableName.toLowerCase(), tableId)

    const columns: Column[] = []
    let columnIndex = 0

    const lines = tableContent.split('\n')
    for (const line of lines) {
      const trimmedLine = line.trim()
      if (!trimmedLine || trimmedLine.startsWith('//') || trimmedLine.startsWith('indexes')) continue

      const columnRegex = /^[`"]?(\w+)[`"]?\s+([A-Za-z0-9_()]+)(?:\s*\[(.*)\])?/i
      const colMatch = columnRegex.exec(trimmedLine)

      if (colMatch) {
        const columnName = colMatch[1]
        const columnType = colMatch[2]
        const constraintsStr = colMatch[3] || ''

        const constraints: Column['constraints'] = []
        let defaultValue: string | undefined
        let referencesTable: string | undefined
        let referencesColumn: string | undefined

        const constraintParts = constraintsStr.split(',').map((p) => p.trim())
        for (const constraint of constraintParts) {
          if (constraint === 'pk') constraints.push('PK')
          if (constraint === 'not null') constraints.push('NOT NULL')
          if (constraint === 'unique') constraints.push('UNIQUE')
          if (constraint.startsWith('default:')) {
            const defaultVal = constraint.replace('default:', '').trim().replace(/`/g, '')
            defaultValue = defaultVal
            constraints.push('DEFAULT')
          }
          if (
            constraint.startsWith('ref:') ||
            constraint.startsWith('ref:>') ||
            constraint.startsWith('ref:<')
          ) {
            constraints.push('FK')
            const refPart = constraint.replace(/ref:\s*[<>]?\s*/, '').trim()
            const [refTable, refCol] = refPart.split('.')
            if (refTable && refCol) {
              referencesTable = refTable
              referencesColumn = refCol
            }
          }
        }

        const columnId = `col-${tableId}-${columnIndex++}`
        columns.push({
          id: columnId,
          name: columnName,
          type: columnType,
          constraints,
          defaultValue,
          referencesTable,
          referencesColumn,
        })
      }
    }

    tables.push({
      id: tableId,
      name: tableName,
      columns,
      position: { x: Math.random() * 400, y: Math.random() * 400 },
    })
  }

  const refRegex = /Ref:\s*(\w+)\.(\w+)\s*([><])\s*(\w+)\.(\w+)/gi
  let refMatch
  while ((refMatch = refRegex.exec(dbml)) !== null) {
    const sourceTableName = refMatch[1]
    const sourceColumnName = refMatch[2]
    const targetTableName = refMatch[4]
    const targetColumnName = refMatch[5]

    const sourceTableId = tableIdMap.get(sourceTableName.toLowerCase())
    const targetTableId = tableIdMap.get(targetTableName.toLowerCase())

    if (sourceTableId && targetTableId) {
      const sourceTable = tables.find((t) => t.id === sourceTableId)
      const targetTable = tables.find((t) => t.id === targetTableId)

      if (sourceTable && targetTable) {
        const sourceColumn = sourceTable.columns.find(
          (c) => c.name.toLowerCase() === sourceColumnName.toLowerCase(),
        )
        const targetColumn = targetTable.columns.find(
          (c) => c.name.toLowerCase() === targetColumnName.toLowerCase(),
        )

        if (sourceColumn && targetColumn) {
          if (!sourceColumn.constraints.includes('FK')) {
            sourceColumn.constraints.push('FK')
          }
          sourceColumn.referencesTable = targetTableName
          sourceColumn.referencesColumn = targetColumnName

          relationships.push({
            id: `rel-${sourceColumn.id}-${targetColumn.id}`,
            sourceTableId,
            sourceColumnId: sourceColumn.id,
            targetTableId,
            targetColumnId: targetColumn.id,
            type: 'many-to-one',
          })
        }
      }
    }
  }

  return { tables, relationships }
}
