import { useEffect } from 'react'
import { activeTaskText, useFocusSettings, useTimer } from '@/features/focus'
import { useHours } from '@/features/hours'
import { localDay } from '@/lib/time'
import { toast } from '@/lib/toast'

/**
 * Ao terminar um foco, oferece lançar o tempo nas Horas (no projeto aberto lá,
 * ou no único projeto ativo). Só um botão: nada é lançado sem você clicar.
 * Fica aqui, na raiz do app, porque liga duas ferramentas que não se conhecem.
 */
export function useFocusToHours(): void {
  useEffect(
    () =>
      useTimer.subscribe((s, prev) => {
        if (s.completedFocusSessions <= prev.completedFocusSessions) return
        if (!useFocusSettings.getState().suggestHours) return
        const minutes = Math.round(prev.duration / 60)
        if (minutes < 1) return
        const task = activeTaskText()
        void offer(minutes, task)
      }),
    [],
  )
}

async function offer(minutes: number, task: string | undefined): Promise<void> {
  const hours = useHours.getState()
  if (!hours.config) await hours.load().catch(() => undefined)
  const { config, projectId } = useHours.getState()
  const active = (config?.projects ?? []).filter((p) => p.status === 'active')
  const project = active.find((p) => p.id === projectId) ?? (active.length === 1 ? active[0] : null)
  if (!project) return
  toast.action(
    `Foco de ${minutes} min${task ? ` em “${task}”` : ''}. Lançar em ${project.name}?`,
    'Lançar',
    () => {
      void (async () => {
        const h = useHours.getState()
        if (h.projectId !== project.id) await h.selectProject(project.id)
        const entry = await useHours
          .getState()
          .addEntry({ date: localDay(), title: task || 'Sessão de foco', minutes })
        if (entry) toast.success(`Lançado em Horas · ${project.name}`)
      })()
    },
  )
}
