import type { Table, Column, ColumnConstraint, Relationship } from '../types'

export function parseSql(sql: string): { tables: Table[]; relationships: Relationship[] } {
  const tables: Table[] = []
  const relationships: Relationship[] = []
  const tableIdMap = new Map<string, string>()

  const createTableRegex =
    /CREATE\s+(?:TEMPORARY\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?(\w+)[`"]?\s*\(([\s\S]*?)\);/gi

  let match
  let tableIndex = 0

  while ((match = createTableRegex.exec(sql)) !== null) {
    const tableName = match[1]
    const columnsContent = match[2]
    const tableId = `table-${tableIndex++}`
    tableIdMap.set(tableName.toLowerCase(), tableId)

    const columns: Column[] = []
    let columnIndex = 0

    const lines = columnsContent.split(',')
    for (const line of lines) {
      const trimmedLine = line.trim()

      if (
        !trimmedLine ||
        trimmedLine.toUpperCase().startsWith('PRIMARY KEY') ||
        trimmedLine.toUpperCase().startsWith('FOREIGN KEY') ||
        trimmedLine.toUpperCase().startsWith('UNIQUE KEY') ||
        trimmedLine.toUpperCase().startsWith('INDEX') ||
        trimmedLine.toUpperCase().startsWith('CONSTRAINT')
      ) {
        continue
      }

      const columnMatch = /^[`"]?(\w+)[`"]?\s+([A-Za-z0-9_()]+)(.*)$/i.exec(trimmedLine)
      if (columnMatch) {
        const columnName = columnMatch[1]
        const columnType = columnMatch[2]
        const constraintsPart = columnMatch[3].toUpperCase()

        const constraints: ColumnConstraint[] = []
        let defaultValue: string | undefined

        if (constraintsPart.includes('PRIMARY KEY')) constraints.push('PK')
        if (constraintsPart.includes('NOT NULL')) constraints.push('NOT NULL')
        if (constraintsPart.includes('UNIQUE')) constraints.push('UNIQUE')
        if (constraintsPart.includes('INDEX')) constraints.push('INDEX')

        const defaultMatch = /DEFAULT\s+(.+?)(?:\s|$)/i.exec(constraintsPart)
        if (defaultMatch) {
          defaultValue = defaultMatch[1]
          constraints.push('DEFAULT')
        }

        const columnId = `col-${tableId}-${columnIndex++}`
        columns.push({
          id: columnId,
          name: columnName,
          type: columnType,
          constraints,
          defaultValue,
        })
      }
    }

    const fkRegex =
      /FOREIGN\s+KEY\s*\([`"]?(\w+)[`"]?\)\s+REFERENCES\s+[`"]?(\w+)[`"]?\s*\([`"]?(\w+)[`"]?\)/gi
    let fkMatch
    while ((fkMatch = fkRegex.exec(columnsContent)) !== null) {
      const sourceColumnName = fkMatch[1]
      const targetTableName = fkMatch[2]
      const targetColumnName = fkMatch[3]

      const sourceColumn = columns.find((c) => c.name.toLowerCase() === sourceColumnName.toLowerCase())
      if (sourceColumn && !sourceColumn.constraints.includes('FK')) {
        sourceColumn.constraints.push('FK')
        sourceColumn.referencesTable = targetTableName
        sourceColumn.referencesColumn = targetColumnName
      }
    }

    tables.push({
      id: tableId,
      name: tableName,
      columns,
      position: undefined,
    })
  }

  for (const table of tables) {
    for (const column of table.columns) {
      if (column.referencesTable && column.referencesColumn) {
        const targetTableId = tableIdMap.get(column.referencesTable.toLowerCase())
        if (targetTableId) {
          const targetColumn = tables
            .find((t) => t.id === targetTableId)
            ?.columns.find((c) => c.name.toLowerCase() === column.referencesColumn!.toLowerCase())

          if (targetColumn) {
            relationships.push({
              id: `rel-${column.id}-${targetColumn.id}`,
              sourceTableId: table.id,
              sourceColumnId: column.id,
              targetTableId,
              targetColumnId: targetColumn.id,
              type: 'one-to-many',
            })
          }
        }
      }
    }
  }

  return { tables, relationships }
}
