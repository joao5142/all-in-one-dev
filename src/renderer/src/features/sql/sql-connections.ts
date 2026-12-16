import { useMemo } from 'react'
import type { SqlConnection } from '@shared/sql'
import { useSql } from './sql-store'

/** Agrupa por projeto e ordena por ambiente (local, dev, homologação, produção). */
export function useConnectionGroups(): [string, SqlConnection[]][] {
  const connections = useSql((s) => s.connections)
  return useMemo(() => {
    const order = { local: 0, dev: 1, staging: 2, prod: 3 } as const
    const map = new Map<string, SqlConnection[]>()
    for (const c of [...connections].sort((a, b) => order[a.env] - order[b.env]))
      map.set(c.project, [...(map.get(c.project) ?? []), c])
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [connections])
}

/** Abre a conexão: volta para a aba dela se já existir. */
export function focusConnection(c: SqlConnection): void {
  const s = useSql.getState()
  const current = s.tabs.find((t) => t.id === s.activeTab)
  if (current?.connId === c.id) return
  const existing = s.tabs.find((t) => t.connId === c.id)
  if (existing) s.setActive(existing.id)
  else s.openTab(c)
}
