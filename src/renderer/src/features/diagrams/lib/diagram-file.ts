import type { Group, InputMode, Relationship, Table } from '../types'

/** Extensão dos diagramas salvos na biblioteca. */
export const DIAGRAM_EXT = '.sqldraw.json'

export interface DiagramSnapshot {
  tables: Table[]
  relationships: Relationship[]
  groups: Group[]
  mode?: InputMode
}

export function serializeDiagram(snapshot: DiagramSnapshot): string {
  return JSON.stringify({ version: 1, ...snapshot }, null, 2)
}

/** Lê um arquivo do SqlDraw (ou desta suíte). Lança erro se não for um diagrama. */
export function parseDiagram(text: string): DiagramSnapshot {
  const data = JSON.parse(text) as Partial<DiagramSnapshot> | null
  if (!data || typeof data !== 'object' || !Array.isArray(data.tables)) {
    throw new Error('O arquivo não é um diagrama válido.')
  }
  return {
    tables: data.tables,
    relationships: Array.isArray(data.relationships) ? data.relationships : [],
    groups: Array.isArray(data.groups) ? data.groups : [],
    mode: data.mode === 'dbml' ? 'dbml' : 'sql',
  }
}

/** "loja.sqldraw.json" -> "loja" */
export function diagramTitle(fileName: string): string {
  return fileName.endsWith(DIAGRAM_EXT)
    ? fileName.slice(0, -DIAGRAM_EXT.length)
    : fileName.replace(/\.json$/i, '')
}

export function isDiagramFile(name: string): boolean {
  return name.toLowerCase().endsWith('.json')
}
