import { useEffect, useState } from 'react'
import { approvedHoursFor, type Proposal } from '@shared/proposals'
import { api } from '@/lib/api'

export interface ProjectHours {
  /** Horas já lançadas no projeto. */
  spent: number
  /** Horas combinadas: as do projeto ou as da proposta. */
  budget: number
}

/** Quanto já foi trabalhado nos projetos das propostas aprovadas. */
export function useProjectHours(proposals: Proposal[], active: boolean): Record<string, ProjectHours> {
  const [hours, setHours] = useState<Record<string, ProjectHours>>({})
  const ids = [...new Set(proposals.flatMap((p) => (p.hoursProjectId ? [p.hoursProjectId] : [])))].join()
  useEffect(() => {
    if (!active || !ids) return
    let current = true
    void (async () => {
      const config = await api.hours.config()
      const list = await Promise.all(
        ids.split(',').map(async (id): Promise<[string, ProjectHours] | null> => {
          const project = config.projects.find((p) => p.id === id)
          if (!project) return null
          const months = await api.hours.months(id)
          return [
            id,
            {
              spent: Math.round(months.reduce((n, m) => n + m.minutes, 0) / 6) / 10,
              budget: project.budgetHours ?? approvedHoursFor(proposals, id),
            },
          ]
        }),
      )
      if (current) setHours(Object.fromEntries(list.filter((x) => x !== null)))
    })().catch(() => undefined)
    return () => {
      current = false
    }
    // `proposals` muda a cada tecla da edição; o que importa são os projetos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, active])
  return hours
}
