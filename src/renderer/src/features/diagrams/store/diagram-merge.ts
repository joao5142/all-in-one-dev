/** Regras puras de importar/mesclar tabelas no diagrama (sem store, testáveis sozinhas). */
import type { Table, Column, Relationship } from '../types'

function findEmptySlot(existing: Table[], index: number): { x: number; y: number } {
  // Place new tables on a fresh grid below the rightmost/bottommost existing
  // table so they don't overlap the current canvas. 3 per row.
  let maxX = 0
  let maxY = 0
  for (const t of existing) {
    if (!t.position) continue
    if (t.position.x > maxX) maxX = t.position.x
    if (t.position.y > maxY) maxY = t.position.y
  }
  const baseY = maxY + 340
  const col = index % 3
  const row = Math.floor(index / 3)
  return { x: 40 + col * 340, y: baseY + row * 340 }
}

function mergeTable(existing: Table, incoming: Table): Table {
  // Preserve existing table identity (id, position, groupId, color, isView)
  // and merge columns by name: existing columns win, new columns are
  // appended.
  const existingColNames = new Set(existing.columns.map((c) => c.name.toLowerCase()))
  const extraColumns = incoming.columns
    .filter((c) => !existingColNames.has(c.name.toLowerCase()))
    .map((c) => ({
      ...c,
      // Ensure the column gets a fresh id tied to the existing table so it
      // doesn't collide with anything the user has already.
      id: 'col-' + existing.id + '-' + Math.random().toString(36).slice(2, 8),
    }))
  return {
    ...existing,
    columns: [...existing.columns, ...extraColumns],
  }
}

// Re-maps relationships from an imported parse (which uses *its own*
// table/column ids) so they reference the ids in the merged store. If a
// referenced table or column can't be resolved we drop the relationship.
function remapRelationships(
  parsedTables: Table[],
  parsedRelationships: Relationship[],
  mergedTables: Table[],
): Relationship[] {
  const remapped: Relationship[] = []
  for (const rel of parsedRelationships) {
    const pSource = parsedTables.find((t) => t.id === rel.sourceTableId)
    const pTarget = parsedTables.find((t) => t.id === rel.targetTableId)
    if (!pSource || !pTarget) continue
    const pSourceCol = pSource.columns.find((c) => c.id === rel.sourceColumnId)
    const pTargetCol = pTarget.columns.find((c) => c.id === rel.targetColumnId)
    if (!pSourceCol || !pTargetCol) continue

    const mSource = mergedTables.find((t) => t.name.toLowerCase() === pSource.name.toLowerCase())
    const mTarget = mergedTables.find((t) => t.name.toLowerCase() === pTarget.name.toLowerCase())
    if (!mSource || !mTarget) continue
    const mSourceCol = mSource.columns.find((c) => c.name.toLowerCase() === pSourceCol.name.toLowerCase())
    const mTargetCol = mTarget.columns.find((c) => c.name.toLowerCase() === pTargetCol.name.toLowerCase())
    if (!mSourceCol || !mTargetCol) continue

    remapped.push({
      ...rel,
      id: rel.id || 'rel-' + Math.random().toString(36).slice(2, 10),
      sourceTableId: mSource.id,
      sourceColumnId: mSourceCol.id,
      targetTableId: mTarget.id,
      targetColumnId: mTargetCol.id,
    })
  }
  return remapped
}

interface MergeResult {
  tables: Table[]
  relationships: Relationship[]
  newTableCount: number
  mergedTableCount: number
  newRelationshipCount: number
}

export function mergeImport(
  current: { tables: Table[]; relationships: Relationship[] },
  parsed: { tables: Table[]; relationships: Relationship[] },
): MergeResult {
  const nameIndex = new Map(current.tables.map((t) => [t.name.toLowerCase(), t]))
  const mergedTables: Table[] = current.tables.map((t) => ({ ...t }))
  let newCount = 0
  let mergedCount = 0

  for (const incoming of parsed.tables) {
    const hit = nameIndex.get(incoming.name.toLowerCase())
    if (hit) {
      // Merge in place.
      const idx = mergedTables.findIndex((t) => t.id === hit.id)
      if (idx >= 0) {
        mergedTables[idx] = mergeTable(mergedTables[idx], incoming)
      }
      mergedCount += 1
    } else {
      const position = findEmptySlot(mergedTables, newCount)
      mergedTables.push({
        ...incoming,
        id: incoming.id || 'table-' + Math.random().toString(36).slice(2, 10),
        position,
      })
      newCount += 1
    }
  }

  // De-dup relationships: signature is (src.col -> tgt.col). Drop any
  // whose endpoints we can't resolve in the merged set.
  const existingSig = new Set<string>()
  for (const rel of current.relationships) {
    const st = mergedTables.find((t) => t.id === rel.sourceTableId)
    const sc = st?.columns.find((c) => c.id === rel.sourceColumnId)
    const tt = mergedTables.find((t) => t.id === rel.targetTableId)
    const tc = tt?.columns.find((c) => c.id === rel.targetColumnId)
    if (st && sc && tt && tc) {
      existingSig.add(
        st.name.toLowerCase() +
          '.' +
          sc.name.toLowerCase() +
          '->' +
          tt.name.toLowerCase() +
          '.' +
          tc.name.toLowerCase(),
      )
    }
  }

  const remapped = remapRelationships(parsed.tables, parsed.relationships, mergedTables)
  const additions: Relationship[] = []
  for (const rel of remapped) {
    const st = mergedTables.find((t) => t.id === rel.sourceTableId)
    const sc = st?.columns.find((c) => c.id === rel.sourceColumnId)
    const tt = mergedTables.find((t) => t.id === rel.targetTableId)
    const tc = tt?.columns.find((c) => c.id === rel.targetColumnId)
    if (!st || !sc || !tt || !tc) continue
    const sig =
      st.name.toLowerCase() +
      '.' +
      sc.name.toLowerCase() +
      '->' +
      tt.name.toLowerCase() +
      '.' +
      tc.name.toLowerCase()
    if (existingSig.has(sig)) continue
    existingSig.add(sig)
    additions.push(rel)
  }

  return {
    tables: mergedTables,
    relationships: [...current.relationships, ...additions],
    newTableCount: newCount,
    mergedTableCount: mergedCount,
    newRelationshipCount: additions.length,
  }
}

// Reconcile FK constraints on columns based on the current relationships.
//
// Conceptual rule (correct DER semantics):
//   A FK always points from a "child/referencing" column to a "parent/referenced"
//   PK column. The FK badge is placed on the referencing side, NEVER on the
//   PK column of the parent table.
//
// Priority order to decide which side holds the FK:
//   1. If exactly one side is a PK -> FK goes on the OTHER (non-PK) side.
//      This is the universal DER rule and it overrides cardinality direction,
//      because users often drag connections in either direction.
//   2. Otherwise, fall back to cardinality:
//        - one-to-many   -> target (the "N" side)
//        - many-to-one   -> source (the "N" side)
//        - one-to-one    -> target (convention)
//        - many-to-many  -> ideally modeled via a junction table; we mark
//                           whichever non-PK side exists. If both are non-PK
//                           we mark both; if both are PK (shared), we skip.
//
// Semantics:
//   - Columns that ARE endpoints of any relationship become "authoritative":
//     their FK state is rebuilt from the relationships (FK added or removed).
//   - Columns that are NOT endpoints of any relationship keep their manual FK
//     as-is. This way users can still set FK manually when they don't have
//     a line drawn yet.
export function reconcileColumnFKs(tables: Table[], relationships: Relationship[]): Table[] {
  type FKInfo = { refTable: string; refColumn: string }
  const fkShouldBe = new Map<string, FKInfo>()
  const endpointKeys = new Set<string>()

  const getColumn = (tableId: string, colId: string) =>
    tables.find((t) => t.id === tableId)?.columns.find((c) => c.id === colId)

  const isPK = (tableId: string, colId: string) => !!getColumn(tableId, colId)?.constraints.includes('PK')

  const setFk = (holderTableId: string, holderColumnId: string, refTableId: string, refColumnId: string) => {
    // Safety net: never place FK on a PK column when the referenced side is
    // NOT a PK. That would be conceptually wrong (FK must reference a PK).
    if (isPK(holderTableId, holderColumnId) && !isPK(refTableId, refColumnId)) {
      return
    }
    const refTable = tables.find((t) => t.id === refTableId)
    const refColumn = refTable?.columns.find((c) => c.id === refColumnId)
    if (!refTable || !refColumn) return
    fkShouldBe.set(holderTableId + ':' + holderColumnId, {
      refTable: refTable.name,
      refColumn: refColumn.name,
    })
  }

  for (const rel of relationships) {
    const sKey = rel.sourceTableId + ':' + rel.sourceColumnId
    const tKey = rel.targetTableId + ':' + rel.targetColumnId
    endpointKeys.add(sKey)
    endpointKeys.add(tKey)

    const sourcePK = isPK(rel.sourceTableId, rel.sourceColumnId)
    const targetPK = isPK(rel.targetTableId, rel.targetColumnId)

    // Rule 1: PK disambiguation. If exactly one side is PK, FK goes on the
    // non-PK side regardless of cardinality direction.
    if (sourcePK && !targetPK) {
      setFk(rel.targetTableId, rel.targetColumnId, rel.sourceTableId, rel.sourceColumnId)
      continue
    }
    if (!sourcePK && targetPK) {
      setFk(rel.sourceTableId, rel.sourceColumnId, rel.targetTableId, rel.targetColumnId)
      continue
    }

    // Rule 2: both are PK or both are non-PK -> fall back to cardinality.
    switch (rel.type) {
      case 'one-to-many':
        setFk(rel.targetTableId, rel.targetColumnId, rel.sourceTableId, rel.sourceColumnId)
        break
      case 'many-to-one':
        setFk(rel.sourceTableId, rel.sourceColumnId, rel.targetTableId, rel.targetColumnId)
        break
      case 'one-to-one':
        setFk(rel.targetTableId, rel.targetColumnId, rel.sourceTableId, rel.sourceColumnId)
        break
      case 'many-to-many':
        setFk(rel.targetTableId, rel.targetColumnId, rel.sourceTableId, rel.sourceColumnId)
        setFk(rel.sourceTableId, rel.sourceColumnId, rel.targetTableId, rel.targetColumnId)
        break
    }
  }

  return tables.map((t) => ({
    ...t,
    columns: t.columns.map((c) => {
      const key = t.id + ':' + c.id
      const info = fkShouldBe.get(key)
      if (info) {
        // Column should be FK referencing info.refTable(info.refColumn).
        const constraints: Column['constraints'] = c.constraints.includes('FK')
          ? c.constraints
          : [...c.constraints, 'FK']
        return {
          ...c,
          constraints,
          referencesTable: info.refTable,
          referencesColumn: info.refColumn,
        }
      }
      if (endpointKeys.has(key)) {
        // Column is an endpoint of a relationship but is NOT the FK side
        // (it's the referenced parent side). Strip any stale FK marking.
        if (!c.constraints.includes('FK')) return c
        const constraints = c.constraints.filter((x) => x !== 'FK')
        const next: Column = { ...c, constraints }
        delete next.referencesTable
        delete next.referencesColumn
        return next
      }
      // Not touched by any relationship: preserve manual FK as-is.
      return c
    }),
  }))
}

// --- Store ---
