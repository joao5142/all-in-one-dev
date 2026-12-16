/** Desfazer/refazer do diagrama: fotos do estado e o empilhamento delas. */
import type { Table, Relationship, Group } from '../types'

// Each entry captures enough state to fully restore the diagram plus a
// human-readable label and timestamp so the user can navigate the history
// from a visual timeline, not only via Ctrl+Z.
export interface HistorySnapshot {
  tables: Table[]
  relationships: Relationship[]
  groups: Group[]
  label: string
  timestamp: number
}

export const MAX_HISTORY = 80

export function snapshotOf(
  state: {
    tables: Table[]
    relationships: Relationship[]
    groups: Group[]
  },
  label: string,
): HistorySnapshot {
  return {
    tables: state.tables,
    relationships: state.relationships,
    groups: state.groups,
    label,
    timestamp: Date.now(),
  }
}

// Returns a patch to be merged into the store that records the current state
// into `past` (with a label describing what the user just did) and clears
// `future`. Compose it with the real update.
export function commit<T extends object>(
  state: { past: HistorySnapshot[]; tables: Table[]; relationships: Relationship[]; groups: Group[] },
  updates: T,
  label: string,
): T & { past: HistorySnapshot[]; future: HistorySnapshot[] } {
  const snap = snapshotOf(state, label)
  const next =
    state.past.length >= MAX_HISTORY
      ? [...state.past.slice(state.past.length - MAX_HISTORY + 1), snap]
      : [...state.past, snap]
  return { ...updates, past: next, future: [] }
}

// ---- Merge helpers for additive SQL/DBML imports ------------------------
