/**
 * API pública da ferramenta Foco: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { SettingsPanel } from './components/SettingsPanel'
export { FocusOverlay } from './components/FocusOverlay'
export { TaskList } from './components/TaskList'
export { TimerEngine, useRemaining } from './useClock'
export { computeStreak, formatMinutes, minutesOn, parseTaskInput } from './lib/focus-logic'
export { useFocusSettings } from './stores/settings-store'
export { useForest } from './stores/forest-store'
export { useTasks, type DayPart, type Task, type TaskPlan } from './stores/tasks-store'
export { activeTaskText, useTimer } from './stores/timer-store'
export { manifest } from './manifest'
