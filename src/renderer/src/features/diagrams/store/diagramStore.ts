import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { persistStorage } from '@/lib/persist-storage'
import type { Table, Column, Relationship, Group, InputMode, DiagramState } from '../types'
import { parseSql } from '../parsers/sqlParser'
import { parseDbml } from '../parsers/dbmlParser'
import { mergeImport, reconcileColumnFKs } from './diagram-merge'
import type { HistorySnapshot } from './history'
import { MAX_HISTORY, snapshotOf, commit } from './history'

// --- History (undo/redo) ---

interface DiagramStore extends DiagramState {
  past: HistorySnapshot[]
  future: HistorySnapshot[]
  // Bumped whenever the canvas should be fully re-synced from the store
  // (undo/redo, hydration, import, reset). Used by App.tsx to rebuild
  // React Flow nodes/edges with authoritative positions from the store.
  syncRev: number
  bumpSyncRev: () => void

  setTables: (tables: Table[]) => void
  setRelationships: (relationships: Relationship[]) => void
  setGroups: (groups: Group[]) => void
  setMode: (mode: InputMode) => void
  setSelectedTableIds: (ids: string[]) => void
  addTable: (table: Table) => void
  updateTable: (tableId: string, updates: Partial<Table>) => void
  deleteTable: (tableId: string) => void
  renameTable: (tableId: string, newName: string) => void
  duplicateTable: (tableId: string) => void
  toggleTableView: (tableId: string) => void
  addColumn: (tableId: string, column: Column) => void
  deleteColumn: (tableId: string, columnId: string) => void
  updateColumn: (tableId: string, columnId: string, updates: Partial<Column>) => void
  addRelationship: (relationship: Relationship) => void
  deleteRelationship: (relationshipId: string) => void
  updateRelationship: (relationshipId: string, updates: Partial<Relationship>) => void
  addGroup: (group: Group) => void
  deleteGroup: (groupId: string) => void
  updateGroup: (groupId: string, updates: Partial<Group>) => void
  addTableToGroup: (tableId: string, groupId: string) => void
  removeTableFromGroup: (tableId: string) => void
  importFromSql: (sql: string, opts?: { replace?: boolean }) => ImportSummary
  importFromDbml: (dbml: string, opts?: { replace?: boolean }) => ImportSummary
  exportToSql: () => string
  exportToDbml: () => string
  autoLayout: () => void
  loadSnapshot: (snapshot: { tables: Table[]; relationships: Relationship[]; groups: Group[] }) => void
  exportSnapshot: () => { tables: Table[]; relationships: Relationship[]; groups: Group[]; mode: InputMode }
  resetDiagram: () => void

  undo: () => boolean
  redo: () => boolean
  canUndo: () => boolean
  canRedo: () => boolean
  // History timeline: `past` has the oldest entry first, `future` has the
  // chronologically next entry first (so index 0 is the nearest redo step).
  // `jumpToHistory` moves the cursor to an arbitrary position in the combined
  // timeline. `index` counts entries in `past` (from 0 upwards) followed by
  // the "current" placeholder and then `future` entries.
  jumpToHistory: (targetPastIndex: number) => boolean
  clearHistory: () => void
}

export interface ImportSummary {
  ok: boolean
  mode: 'merge' | 'replace'
  newTableCount: number
  mergedTableCount: number
  newRelationshipCount: number
  parsedTableCount: number
  parsedRelationshipCount: number
}

export const useDiagramStore = create<DiagramStore>()(
  persist(
    (set, get) => ({
      tables: [],
      relationships: [],
      groups: [],
      mode: 'sql' as InputMode,
      selectedTableIds: [],
      past: [],
      future: [],
      syncRev: 0,
      bumpSyncRev: () => set((s) => ({ syncRev: s.syncRev + 1 })),

      setTables: (tables) => set((s) => commit(s, { tables }, 'Atualizou tabelas')),
      setRelationships: (relationships) =>
        set((s) => commit(s, { relationships }, 'Atualizou relacionamentos')),
      setGroups: (groups) => set((s) => commit(s, { groups }, 'Atualizou grupos')),
      setMode: (mode) => set({ mode }),
      setSelectedTableIds: (ids) => set({ selectedTableIds: ids }),

      addTable: (table) =>
        set((s) => commit(s, { tables: [...s.tables, table] }, 'Adicionou tabela "' + table.name + '"')),

      updateTable: (tableId, updates) =>
        set((s) => {
          const current = s.tables.find((t) => t.id === tableId)
          // Don't spam history with every pixel of a drag: merge into the
          // top of `past` when the previous entry was also a move of the
          // same table and less than 800ms ago.
          const onlyPosition =
            updates &&
            Object.keys(updates).length === 1 &&
            Object.prototype.hasOwnProperty.call(updates, 'position')
          const label = onlyPosition
            ? 'Moveu "' + (current?.name || 'tabela') + '"'
            : 'Editou tabela "' + (current?.name || '') + '"'
          const nextTables = s.tables.map((t) => (t.id === tableId ? { ...t, ...updates } : t))
          const last = s.past[s.past.length - 1]
          if (onlyPosition && last && last.label === label && Date.now() - last.timestamp < 800) {
            // Replace the head of past-no new snapshot- so a continuous drag
            // collapses into a single undo step.
            return { tables: nextTables, future: [] }
          }
          return commit(s, { tables: nextTables }, label)
        }),

      deleteTable: (tableId) =>
        set((s) => {
          const label = 'Removeu tabela "' + (s.tables.find((t) => t.id === tableId)?.name || '') + '"'
          return commit(
            s,
            {
              tables: s.tables.filter((t) => t.id !== tableId),
              relationships: s.relationships.filter(
                (r) => r.sourceTableId !== tableId && r.targetTableId !== tableId,
              ),
              groups: s.groups.map((g) => ({
                ...g,
                tableIds: g.tableIds.filter((id) => id !== tableId),
              })),
            },
            label,
          )
        }),

      renameTable: (tableId, newName) =>
        set((s) => {
          const prev = s.tables.find((t) => t.id === tableId)?.name || ''
          const renamed = s.tables.map((t) => (t.id === tableId ? { ...t, name: newName } : t))
          return commit(
            s,
            { tables: reconcileColumnFKs(renamed, s.relationships) },
            'Renomeou "' + prev + '" para "' + newName + '"',
          )
        }),

      duplicateTable: (tableId) =>
        set((s) => {
          const original = s.tables.find((t) => t.id === tableId)
          if (!original) return {}
          const newTableId = 'table-' + Date.now()
          const newColumns: Column[] = original.columns.map((col) => ({
            ...col,
            id: 'col-' + newTableId + '-' + Math.random(),
          }))
          const duplicated: Table = {
            ...original,
            id: newTableId,
            name: original.name + '_copy',
            columns: newColumns,
            position: original.position
              ? { x: original.position.x + 60, y: original.position.y + 60 }
              : undefined,
          }
          return commit(s, { tables: [...s.tables, duplicated] }, 'Duplicou tabela "' + original.name + '"')
        }),

      toggleTableView: (tableId) =>
        set((s) => {
          const current = s.tables.find((t) => t.id === tableId)
          return commit(
            s,
            {
              tables: s.tables.map((t) => (t.id === tableId ? { ...t, isView: !t.isView } : t)),
            },
            (current?.isView ? 'Tabela "' : 'View "') + (current?.name || '') + '"',
          )
        }),

      addColumn: (tableId, column) =>
        set((s) => {
          const t = s.tables.find((x) => x.id === tableId)
          return commit(
            s,
            {
              tables: s.tables.map((x) => (x.id === tableId ? { ...x, columns: [...x.columns, column] } : x)),
            },
            'Adicionou coluna "' + column.name + '" em "' + (t?.name || '') + '"',
          )
        }),

      deleteColumn: (tableId, columnId) =>
        set((s) => {
          const t = s.tables.find((x) => x.id === tableId)
          const col = t?.columns.find((c) => c.id === columnId)
          const tables = s.tables.map((x) =>
            x.id === tableId ? { ...x, columns: x.columns.filter((c) => c.id !== columnId) } : x,
          )
          const relationships = s.relationships.filter(
            (r) => r.sourceColumnId !== columnId && r.targetColumnId !== columnId,
          )
          return commit(
            s,
            {
              tables: reconcileColumnFKs(tables, relationships),
              relationships,
            },
            'Removeu coluna "' + (col?.name || '') + '" de "' + (t?.name || '') + '"',
          )
        }),

      updateColumn: (tableId, columnId, updates) =>
        set((s) => {
          const t = s.tables.find((x) => x.id === tableId)
          const col = t?.columns.find((c) => c.id === columnId)
          const tables = s.tables.map((x) =>
            x.id === tableId
              ? {
                  ...x,
                  columns: x.columns.map((c) => (c.id === columnId ? { ...c, ...updates } : c)),
                }
              : x,
          )
          return commit(
            s,
            { tables: reconcileColumnFKs(tables, s.relationships) },
            'Editou coluna "' + (col?.name || '') + '" de "' + (t?.name || '') + '"',
          )
        }),

      addRelationship: (relationship) =>
        set((s) => {
          const relationships = [...s.relationships, relationship]
          const st = s.tables.find((t) => t.id === relationship.sourceTableId)
          const tt = s.tables.find((t) => t.id === relationship.targetTableId)
          return commit(
            s,
            {
              relationships,
              tables: reconcileColumnFKs(s.tables, relationships),
            },
            'Ligou "' + (st?.name || '') + '" a "' + (tt?.name || '') + '"',
          )
        }),

      deleteRelationship: (relationshipId) =>
        set((s) => {
          const relationships = s.relationships.filter((r) => r.id !== relationshipId)
          return commit(
            s,
            {
              relationships,
              tables: reconcileColumnFKs(s.tables, relationships),
            },
            'Removeu relacionamento',
          )
        }),

      updateRelationship: (relationshipId, updates) =>
        set((s) => {
          const relationships = s.relationships.map((r) =>
            r.id === relationshipId ? { ...r, ...updates } : r,
          )
          return commit(
            s,
            {
              relationships,
              tables: reconcileColumnFKs(s.tables, relationships),
            },
            'Editou relacionamento',
          )
        }),

      addGroup: (group) =>
        set((s) => commit(s, { groups: [...s.groups, group] }, 'Adicionou grupo "' + group.name + '"')),

      deleteGroup: (groupId) =>
        set((s) => {
          const label = 'Removeu grupo "' + (s.groups.find((g) => g.id === groupId)?.name || '') + '"'
          return commit(
            s,
            {
              groups: s.groups.filter((g) => g.id !== groupId),
              tables: s.tables.map((t) => (t.groupId === groupId ? { ...t, groupId: undefined } : t)),
            },
            label,
          )
        }),

      updateGroup: (groupId, updates) =>
        set((s) =>
          commit(
            s,
            { groups: s.groups.map((g) => (g.id === groupId ? { ...g, ...updates } : g)) },
            'Editou grupo "' + (s.groups.find((g) => g.id === groupId)?.name || '') + '"',
          ),
        ),

      addTableToGroup: (tableId, groupId) =>
        set((s) =>
          commit(
            s,
            {
              tables: s.tables.map((t) => (t.id === tableId ? { ...t, groupId } : t)),
              groups: s.groups.map((g) =>
                g.id === groupId && !g.tableIds.includes(tableId)
                  ? { ...g, tableIds: [...g.tableIds, tableId] }
                  : g,
              ),
            },
            'Moveu tabela para grupo',
          ),
        ),

      removeTableFromGroup: (tableId) =>
        set((s) =>
          commit(
            s,
            {
              tables: s.tables.map((t) => (t.id === tableId ? { ...t, groupId: undefined } : t)),
              groups: s.groups.map((g) => ({
                ...g,
                tableIds: g.tableIds.filter((id) => id !== tableId),
              })),
            },
            'Removeu tabela do grupo',
          ),
        ),

      importFromSql: (sql, opts) => {
        const parsed = parseSql(sql)
        let summary: ImportSummary = {
          ok: true,
          mode: opts?.replace ? 'replace' : 'merge',
          newTableCount: 0,
          mergedTableCount: 0,
          newRelationshipCount: 0,
          parsedTableCount: parsed.tables.length,
          parsedRelationshipCount: parsed.relationships.length,
        }
        set((s) => {
          if (opts?.replace) {
            summary = {
              ...summary,
              newTableCount: parsed.tables.length,
              newRelationshipCount: parsed.relationships.length,
            }
            return {
              ...commit(
                s,
                {
                  tables: parsed.tables,
                  relationships: parsed.relationships,
                  mode: 'sql' as InputMode,
                },
                'Substituiu diagrama por SQL importado (' + parsed.tables.length + ' tabelas)',
              ),
              syncRev: s.syncRev + 1,
            }
          }
          const merged = mergeImport({ tables: s.tables, relationships: s.relationships }, parsed)
          summary = {
            ...summary,
            newTableCount: merged.newTableCount,
            mergedTableCount: merged.mergedTableCount,
            newRelationshipCount: merged.newRelationshipCount,
          }
          const label =
            'Importou SQL (' + merged.newTableCount + ' nova(s), ' + merged.mergedTableCount + ' mesclada(s))'
          return {
            ...commit(
              s,
              {
                tables: reconcileColumnFKs(merged.tables, merged.relationships),
                relationships: merged.relationships,
                mode: 'sql' as InputMode,
              },
              label,
            ),
            syncRev: s.syncRev + 1,
          }
        })
        return summary
      },

      importFromDbml: (dbml, opts) => {
        const parsed = parseDbml(dbml)
        let summary: ImportSummary = {
          ok: true,
          mode: opts?.replace ? 'replace' : 'merge',
          newTableCount: 0,
          mergedTableCount: 0,
          newRelationshipCount: 0,
          parsedTableCount: parsed.tables.length,
          parsedRelationshipCount: parsed.relationships.length,
        }
        set((s) => {
          if (opts?.replace) {
            summary = {
              ...summary,
              newTableCount: parsed.tables.length,
              newRelationshipCount: parsed.relationships.length,
            }
            return {
              ...commit(
                s,
                {
                  tables: parsed.tables,
                  relationships: parsed.relationships,
                  mode: 'dbml' as InputMode,
                },
                'Substituiu diagrama por DBML importado (' + parsed.tables.length + ' tabelas)',
              ),
              syncRev: s.syncRev + 1,
            }
          }
          const merged = mergeImport({ tables: s.tables, relationships: s.relationships }, parsed)
          summary = {
            ...summary,
            newTableCount: merged.newTableCount,
            mergedTableCount: merged.mergedTableCount,
            newRelationshipCount: merged.newRelationshipCount,
          }
          const label =
            'Importou DBML (' +
            merged.newTableCount +
            ' nova(s), ' +
            merged.mergedTableCount +
            ' mesclada(s))'
          return {
            ...commit(
              s,
              {
                tables: reconcileColumnFKs(merged.tables, merged.relationships),
                relationships: merged.relationships,
                mode: 'dbml' as InputMode,
              },
              label,
            ),
            syncRev: s.syncRev + 1,
          }
        })
        return summary
      },

      exportToSql: () => {
        const { tables } = get()
        let sql = ''
        for (const table of tables) {
          sql += 'CREATE TABLE ' + table.name + ' (\n'
          const columnDefs: string[] = []
          for (const col of table.columns) {
            let colDef = '  ' + col.name + ' ' + col.type
            if (col.constraints.includes('PK')) colDef += ' PRIMARY KEY'
            if (col.constraints.includes('NOT NULL')) colDef += ' NOT NULL'
            if (col.constraints.includes('UNIQUE')) colDef += ' UNIQUE'
            if (col.constraints.includes('DEFAULT') && col.defaultValue) {
              colDef += ' DEFAULT ' + col.defaultValue
            }
            columnDefs.push(colDef)
          }
          for (const col of table.columns) {
            if (col.constraints.includes('FK') && col.referencesTable && col.referencesColumn) {
              columnDefs.push(
                '  FOREIGN KEY (' +
                  col.name +
                  ') REFERENCES ' +
                  col.referencesTable +
                  '(' +
                  col.referencesColumn +
                  ')',
              )
            }
          }
          sql += columnDefs.join(',\n')
          sql += '\n);\n\n'
        }
        return sql
      },

      exportToDbml: () => {
        const { tables, relationships } = get()
        let dbml = ''
        for (const table of tables) {
          dbml += 'Table ' + table.name + ' {\n'
          for (const col of table.columns) {
            const constraints: string[] = []
            if (col.constraints.includes('PK')) constraints.push('pk')
            if (col.constraints.includes('NOT NULL')) constraints.push('not null')
            if (col.constraints.includes('UNIQUE')) constraints.push('unique')
            if (col.constraints.includes('DEFAULT') && col.defaultValue) {
              constraints.push('default: ' + col.defaultValue)
            }
            const constraintStr = constraints.length > 0 ? ' [' + constraints.join(', ') + ']' : ''
            dbml += '  ' + col.name + ' ' + col.type + constraintStr + '\n'
          }
          dbml += '}\n\n'
        }
        for (const rel of relationships) {
          const sourceTable = tables.find((t) => t.id === rel.sourceTableId)
          const sourceCol = sourceTable?.columns.find((c) => c.id === rel.sourceColumnId)
          const targetTable = tables.find((t) => t.id === rel.targetTableId)
          const targetCol = targetTable?.columns.find((c) => c.id === rel.targetColumnId)
          if (sourceTable && sourceCol && targetTable && targetCol) {
            dbml +=
              'Ref: ' +
              sourceTable.name +
              '.' +
              sourceCol.name +
              ' > ' +
              targetTable.name +
              '.' +
              targetCol.name +
              '\n'
          }
        }
        return dbml
      },

      autoLayout: () => {
        set((s) => {
          const newTables = s.tables.map((t) => ({ ...t }))
          const itemsPerRow = 3
          const xSpacing = 340
          const ySpacing = 340
          newTables.forEach((table, index) => {
            const row = Math.floor(index / itemsPerRow)
            const col = index % itemsPerRow
            table.position = { x: col * xSpacing + 40, y: row * ySpacing + 40 }
          })
          return {
            ...commit(s, { tables: newTables }, 'Reorganizou layout automaticamente'),
            syncRev: s.syncRev + 1,
          }
        })
      },

      loadSnapshot: (snapshot) =>
        set((s) => ({
          ...commit(
            s,
            {
              tables: snapshot.tables || [],
              relationships: snapshot.relationships || [],
              groups: snapshot.groups || [],
            },
            'Carregou diagrama de arquivo',
          ),
          syncRev: s.syncRev + 1,
        })),

      exportSnapshot: () => {
        const { tables, relationships, groups, mode } = get()
        return { tables, relationships, groups, mode }
      },

      resetDiagram: () =>
        set((s) => ({
          ...commit(s, { tables: [], relationships: [], groups: [], selectedTableIds: [] }, 'Novo diagrama'),
          syncRev: s.syncRev + 1,
        })),

      undo: () => {
        const s = get()
        if (s.past.length === 0) return false
        const snap = s.past[s.past.length - 1]
        // The label on the "current" frame we push into `future` describes
        // what is being undone, so the user can read it in the redo list.
        const cur = snapshotOf(s, snap.label)
        const nextFuture =
          s.future.length >= MAX_HISTORY ? [cur, ...s.future.slice(0, MAX_HISTORY - 1)] : [cur, ...s.future]
        set({
          past: s.past.slice(0, -1),
          future: nextFuture,
          tables: snap.tables,
          relationships: snap.relationships,
          groups: snap.groups,
          syncRev: s.syncRev + 1,
        })
        return true
      },

      redo: () => {
        const s = get()
        if (s.future.length === 0) return false
        const snap = s.future[0]
        const cur = snapshotOf(s, snap.label)
        const nextPast =
          s.past.length >= MAX_HISTORY
            ? [...s.past.slice(s.past.length - MAX_HISTORY + 1), cur]
            : [...s.past, cur]
        set({
          past: nextPast,
          future: s.future.slice(1),
          tables: snap.tables,
          relationships: snap.relationships,
          groups: snap.groups,
          syncRev: s.syncRev + 1,
        })
        return true
      },

      canUndo: () => get().past.length > 0,
      canRedo: () => get().future.length > 0,

      // Jump to an arbitrary entry in the timeline.
      //
      // The combined timeline the UI exposes is:
      //   past[0], past[1], ... past[n-1], <current>, future[0], future[1]...
      //
      // `targetPastIndex` is the index of the *past* entry the user wants to
      // restore. If it's >= past.length the user clicked the "current" row
      // (no-op). Negative values are clamped.
      jumpToHistory: (targetPastIndex) => {
        const s = get()
        const pastLen = s.past.length
        const futureLen = s.future.length
        const total = pastLen + 1 + futureLen // include current
        const currentIndex = pastLen // 0-based position of the "current" row

        if (targetPastIndex < 0 || targetPastIndex >= total) return false
        if (targetPastIndex === currentIndex) return false

        if (targetPastIndex < currentIndex) {
          // Going backward: restore past[targetPastIndex], push everything
          // after it (plus current) into future.
          const snap = s.past[targetPastIndex]
          const movedToFuture: HistorySnapshot[] = [
            ...s.past.slice(targetPastIndex + 1),
            snapshotOf(s, snap.label),
          ]
          // Order: nearest-to-current first so future[0] is the next redo.
          const nextFuture = [...movedToFuture.reverse(), ...s.future].slice(0, MAX_HISTORY)
          set({
            past: s.past.slice(0, targetPastIndex),
            future: nextFuture,
            tables: snap.tables,
            relationships: snap.relationships,
            groups: snap.groups,
            syncRev: s.syncRev + 1,
          })
          return true
        }

        // Going forward (redo). targetPastIndex > currentIndex means the
        // user clicked an entry in the future list; its position in
        // `future` is targetPastIndex - currentIndex - 1.
        const futureIdx = targetPastIndex - currentIndex - 1
        const snap = s.future[futureIdx]
        // Everything in future up to and including futureIdx becomes past
        // (the last one becomes the "current", which we replace by snap).
        const movedToPast: HistorySnapshot[] = [
          snapshotOf(s, s.future[0]?.label || 'Estado'),
          ...s.future.slice(0, futureIdx).map((f) => ({ ...f })),
        ]
        const nextPast = [...s.past, ...movedToPast].slice(-MAX_HISTORY)
        set({
          past: nextPast,
          future: s.future.slice(futureIdx + 1),
          tables: snap.tables,
          relationships: snap.relationships,
          groups: snap.groups,
          syncRev: s.syncRev + 1,
        })
        return true
      },

      clearHistory: () => set({ past: [], future: [] }),
    }),
    {
      name: 'sqldraw-diagram-v1',
      storage: persistStorage,
      partialize: (state) => ({
        tables: state.tables,
        relationships: state.relationships,
        groups: state.groups,
        mode: state.mode,
        // Keep the history alongside the diagram so Ctrl+Z still works
        // after closing and reopening the app. Cap to the last entries so
        // the persisted payload doesn't grow unbounded.
        past: state.past.slice(-MAX_HISTORY),
        future: state.future.slice(0, MAX_HISTORY),
      }),
      version: 2,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      migrate: (persisted: any, fromVersion: number) => {
        // v1 did not persist `past`/`future`. Seed them as empty so the
        // store rehydrates cleanly.
        const p = persisted || {}
        if (fromVersion < 2) {
          return { ...p, past: [], future: [] }
        }
        return p
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.syncRev = (state.syncRev || 0) + 1
        }
      },
    },
  ),
)
