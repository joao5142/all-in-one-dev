export type ColumnConstraint = 'PK' | 'FK' | 'UNIQUE' | 'NOT NULL' | 'DEFAULT' | 'INDEX'

export interface Column {
  id: string
  name: string
  type: string
  constraints: ColumnConstraint[]
  defaultValue?: string
  referencesTable?: string
  referencesColumn?: string
}

export interface Table {
  id: string
  name: string
  columns: Column[]
  isView?: boolean
  groupId?: string
  position?: { x: number; y: number }
  color?: string
}

export type RelationshipType = 'one-to-one' | 'one-to-many' | 'many-to-one' | 'many-to-many'

export interface Relationship {
  id: string
  sourceTableId: string
  sourceColumnId: string
  targetTableId: string
  targetColumnId: string
  type: RelationshipType
}

export interface Group {
  id: string
  name: string
  color: string
  tableIds: string[]
  position?: { x: number; y: number }
  width?: number
  height?: number
}

export type InputMode = 'sql' | 'dbml'

export interface DiagramState {
  tables: Table[]
  relationships: Relationship[]
  groups: Group[]
  mode: InputMode
  selectedTableIds: string[]
}
