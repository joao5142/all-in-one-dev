import { useFocusSettings } from './stores/settings-store'
import { useTimer } from './stores/timer-store'

/** Escolhe a tarefa e, se o timer estiver parado, começa um foco. */
export function focusOn(taskId: string): void {
  const timer = useTimer.getState()
  timer.setActiveTask(taskId)
  if (timer.status !== 'idle') return
  timer.choose('focus')
  timer.start(useFocusSettings.getState().focusMinutes)
}
