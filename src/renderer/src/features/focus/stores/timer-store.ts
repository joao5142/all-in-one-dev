import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { toast } from '@/lib/toast'
import { persistStorage } from '@/lib/persist-storage'
import { remainingSeconds } from '../lib/focus-logic'
import { useForest } from './forest-store'
import { useFocusSettings } from './settings-store'
import { useTasks } from './tasks-store'

export type TimerMode = 'focus' | 'break'
export type TimerStatus = 'idle' | 'running' | 'paused'
/** O que está escolhido no seletor do timer. */
export type TimerKind = 'focus' | 'short' | 'long'

interface TimerState {
  mode: TimerMode
  status: TimerStatus
  /** Duração total da sessão atual, em segundos. */
  duration: number
  /** Quando rodando: horário (ms) em que termina. */
  endsAt: number | null
  /** Quando pausado: segundos que faltavam. */
  pausedRemaining: number | null
  activeTaskId: string | null
  completedFocusSessions: number
  /** Em pausa: curta ou longa. */
  breakKind: 'short' | 'long'
  /** Modo foco total (tela cheia) aberto. */
  overlay: boolean

  setDuration: (minutes: number) => void
  /** Escolhe foco, pausa curta ou pausa longa (só parado). */
  choose: (kind: TimerKind) => void
  start: (minutes?: number) => void
  pause: () => void
  resume: () => void
  /** Desistir: a árvore morre. */
  giveUp: () => void
  /** Chamado pelo motor do timer quando o tempo acaba. */
  finish: () => void
  setActiveTask: (id: string | null) => void
  setOverlay: (on: boolean) => void
}

export const useTimer = create<TimerState>()(
  persist(
    (set, get) => ({
      mode: 'focus',
      status: 'idle',
      duration: 25 * 60,
      endsAt: null,
      pausedRemaining: null,
      activeTaskId: null,
      completedFocusSessions: 0,
      breakKind: 'short',
      overlay: false,

      setDuration: (minutes) => {
        if (get().status !== 'idle') return
        set({ duration: minutes * 60, mode: 'focus' })
      },

      choose: (kind) => {
        if (get().status !== 'idle') return
        const s = useFocusSettings.getState()
        if (kind === 'focus') set({ mode: 'focus', duration: s.focusMinutes * 60 })
        else
          set({
            mode: 'break',
            breakKind: kind,
            duration: (kind === 'long' ? s.longBreakMinutes : s.shortBreakMinutes) * 60,
          })
      },

      start: (minutes) => {
        const duration = minutes ? minutes * 60 : get().duration
        set({ status: 'running', duration, endsAt: Date.now() + duration * 1000, pausedRemaining: null })
      },

      pause: () => {
        const { status, endsAt } = get()
        if (status !== 'running' || endsAt === null) return
        set({ status: 'paused', pausedRemaining: remainingSeconds(endsAt, Date.now()), endsAt: null })
      },

      resume: () => {
        const { status, pausedRemaining } = get()
        if (status !== 'paused' || pausedRemaining === null) return
        set({ status: 'running', endsAt: Date.now() + pausedRemaining * 1000, pausedRemaining: null })
      },

      giveUp: () => {
        const { mode, duration } = get()
        if (mode === 'focus') {
          useForest
            .getState()
            .plant({ date: new Date().toISOString(), minutes: 0, kind: 'dead', task: activeTaskText() })
          toast.error('A árvore murchou. Tente de novo!')
        }
        set({
          status: 'idle',
          endsAt: null,
          pausedRemaining: null,
          mode: 'focus',
          overlay: false,
          duration: mode === 'focus' ? duration : useFocusSettings.getState().focusMinutes * 60,
        })
      },

      finish: () => {
        const { mode, duration, completedFocusSessions } = get()
        const settings = useFocusSettings.getState()
        if (mode === 'focus') {
          const minutes = Math.round(duration / 60)
          useForest.getState().plant({
            date: new Date().toISOString(),
            minutes,
            kind: 'tree',
            task: activeTaskText(),
            taskId: get().activeTaskId ?? undefined,
          })
          const sessions = completedFocusSessions + 1
          const isLong = sessions % settings.longBreakEvery === 0
          const breakMinutes = isLong ? settings.longBreakMinutes : settings.shortBreakMinutes
          announce('Foco completo!', `Você focou ${minutes} min. Hora de uma pausa de ${breakMinutes} min.`)
          set({
            completedFocusSessions: sessions,
            breakKind: isLong ? 'long' : 'short',
            mode: 'break',
            duration: breakMinutes * 60,
            status: settings.autoStartBreaks ? 'running' : 'idle',
            endsAt: settings.autoStartBreaks ? Date.now() + breakMinutes * 60_000 : null,
            pausedRemaining: null,
            overlay: false,
          })
        } else {
          announce('Pausa terminou', 'Pronto para a próxima sessão?')
          set({
            mode: 'focus',
            duration: settings.focusMinutes * 60,
            status: 'idle',
            endsAt: null,
            pausedRemaining: null,
          })
        }
      },

      setActiveTask: (id) => set({ activeTaskId: id }),
      setOverlay: (on) => set({ overlay: on }),
    }),
    {
      name: 'timer',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({
        mode: s.mode,
        status: s.status,
        duration: s.duration,
        endsAt: s.endsAt,
        pausedRemaining: s.pausedRemaining,
        activeTaskId: s.activeTaskId,
        completedFocusSessions: s.completedFocusSessions,
        breakKind: s.breakKind,
      }),
    },
  ),
)

/** Texto da tarefa em foco (para a floresta e o lançamento nas Horas). */
export function activeTaskText(): string | undefined {
  const id = useTimer.getState().activeTaskId
  return useTasks.getState().tasks.find((t) => t.id === id)?.text
}

function announce(title: string, body: string): void {
  const settings = useFocusSettings.getState()
  toast.success(title)
  if (settings.sound) playChime()
  if (settings.notify && 'Notification' in window) {
    try {
      new Notification(title, { body, silent: true })
    } catch {
      /* notificações podem estar desativadas no sistema */
    }
  }
}

function playChime(): void {
  try {
    const ctx = new AudioContext()
    ;[523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.15)
      gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + i * 0.15 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.15 + 0.5)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.15)
      osc.stop(ctx.currentTime + i * 0.15 + 0.55)
    })
  } catch {
    /* sem áudio disponível */
  }
}

/** Segundos restantes no instante `now`, para qualquer estado do timer. */
export function selectRemaining(
  s: Pick<TimerState, 'status' | 'endsAt' | 'pausedRemaining' | 'duration'>,
  now: number,
): number {
  if (s.status === 'running' && s.endsAt !== null) return remainingSeconds(s.endsAt, now)
  if (s.status === 'paused' && s.pausedRemaining !== null) return s.pausedRemaining
  return s.duration
}
