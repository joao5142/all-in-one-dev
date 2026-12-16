import { useMemo } from 'react'
import { Coffee, Pause, Play, Sprout } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Tag } from '@/components/ui/Tag'
import { cn } from '@/lib/cn'
import { formatClock } from '@/lib/time'
import { computeStreak, formatMinutes, todayStats, treeStage } from '../lib/focus-logic'
import { confirmGiveUp } from '../lib/give-up'
import { useForest } from '../stores/forest-store'
import { useFocusSettings } from '../stores/settings-store'
import { useTasks } from '../stores/tasks-store'
import { useTimer, type TimerKind } from '../stores/timer-store'
import { useRemaining } from '../useClock'
import { TreeArt } from './TreeArt'

const RING = 140
const CIRCUMFERENCE = 2 * Math.PI * RING

/**
 * Timer do Foco: seletor de foco/pausa, anel grande na cor da ferramenta,
 * sessões do ciclo, a tarefa em foco e os números do dia.
 */
export function TimerPanel() {
  const { mode, status, duration, breakKind, completedFocusSessions, activeTaskId, start, pause, resume } =
    useTimer()
  const remaining = useRemaining()
  const settings = useFocusSettings()
  const entries = useForest((s) => s.entries)
  const progress = duration > 0 ? 1 - remaining / duration : 0
  const kind: TimerKind = mode === 'focus' ? 'focus' : breakKind
  const every = Math.max(1, settings.longBreakEvery)
  // Sessão atual dentro do ciclo (1..every). Logo depois da última, o ciclo mostra todas feitas.
  const doneInCycle =
    completedFocusSessions % every || (completedFocusSessions > 0 && mode === 'break' ? every : 0)
  const current = Math.min(every, doneInCycle + (mode === 'focus' ? 1 : 0))
  const today = todayStats(entries)
  const streak = computeStreak(entries)
  const presets = [...new Set([15, settings.focusMinutes, 50])]
    .sort((a, b) => a - b)
    .filter((m) => m * 60 !== duration)

  const choices: Array<{ id: TimerKind; label: string }> = [
    { id: 'focus', label: `Foco ${mode === 'focus' ? Math.round(duration / 60) : settings.focusMinutes}` },
    { id: 'short', label: `Pausa curta ${settings.shortBreakMinutes}` },
    { id: 'long', label: `Pausa longa ${settings.longBreakMinutes}` },
  ]

  return (
    <section className="flex w-full max-w-[560px] flex-col items-center gap-[18px] py-8">
      <div role="group" aria-label="Tipo de sessão" className="flex flex-wrap justify-center gap-1.5">
        {choices.map((c) => {
          const on = c.id === kind
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              disabled={status !== 'idle' && !on}
              onClick={() => useTimer.getState().choose(c.id)}
              className={cn(
                'h-8 rounded-full border px-3.5 text-[13px] transition-colors disabled:opacity-40',
                on
                  ? 'border-hue/45 bg-hue/15 font-semibold text-hue'
                  : 'border-line font-medium text-ink-muted hover:text-ink',
              )}
            >
              {c.label}
            </button>
          )
        })}
      </div>

      <Ring progress={status === 'idle' ? 0 : progress}>
        {mode === 'focus' && status !== 'idle' ? (
          // No início a árvore ainda é semente: mostra um broto em vez do desenho vazio.
          treeStage(progress) === 0 ? (
            <Sprout size={30} strokeWidth={1.6} className="mb-2 text-ok" />
          ) : (
            <TreeArt stage={treeStage(progress)} size={72} />
          )
        ) : mode === 'break' ? (
          <Coffee size={30} strokeWidth={1.6} className="mb-2 text-ink-faint" />
        ) : null}
        <div className="font-mono text-[64px] font-semibold leading-none tracking-tight" aria-live="off">
          {formatClock(remaining)}
        </div>
        <div className="pt-2 text-sm text-ink-muted">
          {mode === 'focus'
            ? `foco · sessão ${current} de ${every}`
            : breakKind === 'long'
              ? 'pausa longa'
              : 'pausa curta'}
          {status === 'paused' && ' · pausado'}
        </div>
      </Ring>

      <div
        className="flex items-center gap-2"
        aria-label={`Sessão ${current} de ${every} do ciclo`}
        role="img"
      >
        {Array.from({ length: every }, (_, i) => (
          <span
            key={i}
            className={cn(
              'h-2.5 w-2.5 rounded-full border-2',
              i < doneInCycle ? 'border-hue bg-hue' : i < current ? 'border-hue' : 'border-line',
            )}
          />
        ))}
      </div>

      <FocusTaskCard taskId={activeTaskId} />

      <div className="flex flex-wrap items-center justify-center gap-2">
        {status === 'idle' && (
          <Button variant="hue" size="lg" icon={<Play size={14} />} onClick={() => start()}>
            {mode === 'break' ? 'Começar pausa' : 'Começar foco'}
          </Button>
        )}
        {status === 'running' && (
          <Button variant="hue" size="lg" icon={<Pause size={14} />} onClick={pause}>
            Pausar
          </Button>
        )}
        {status === 'paused' && (
          <Button variant="hue" size="lg" icon={<Play size={14} />} onClick={resume}>
            Continuar
          </Button>
        )}
        {status !== 'idle' && (
          <Button variant="ghost" size="lg" onClick={() => void confirmGiveUp()}>
            {mode === 'focus' ? 'Desistir' : 'Pular pausa'}
          </Button>
        )}
        {status === 'idle' &&
          mode === 'focus' &&
          presets.map((m) => (
            <Button
              key={m}
              variant="outline"
              size="lg"
              title={`Mudar a sessão para ${m} minutos`}
              onClick={() => useTimer.getState().setDuration(m)}
            >
              {m} min
            </Button>
          ))}
      </div>

      <TodayTrees trees={today.trees} />

      <div className="grid w-full grid-cols-3 gap-2.5">
        <Stat label="Foco hoje" value={formatMinutes(today.minutes)} />
        <Stat label="Sessões hoje" value={String(today.trees)} />
        <Stat label="Sequência" value={`${streak} ${streak === 1 ? 'dia' : 'dias'}`} />
      </div>
    </section>
  )
}

function Ring({ progress, children }: { progress: number; children: React.ReactNode }) {
  // Parado, o anel aparece cheio e suave; rodando, a parte que falta vai sumindo.
  const offset = progress > 0 ? CIRCUMFERENCE * progress : 0
  return (
    <div className="relative h-[320px] w-[320px]">
      <svg aria-hidden="true" width="320" height="320" viewBox="0 0 320 320" className="absolute inset-0">
        <circle cx="160" cy="160" r={RING} fill="none" strokeWidth="8" className="stroke-hue/15" />
        <circle
          cx="160"
          cy="160"
          r={RING}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={offset}
          transform="rotate(-90 160 160)"
          className="stroke-hue transition-[stroke-dashoffset] duration-1000 ease-linear"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  )
}

/** "Focando em": a tarefa escolhida, com tags, e um seletor para trocar. */
function FocusTaskCard({ taskId }: { taskId: string | null }) {
  const allTasks = useTasks((s) => s.tasks)
  const entries = useForest((s) => s.entries)
  const open = useMemo(() => allTasks.filter((t) => !t.done), [allTasks])
  const task = allTasks.find((t) => t.id === taskId)
  const sessions = task ? entries.filter((e) => e.kind === 'tree' && e.task === task.text).length : 0

  return (
    <div className="flex w-full max-w-[440px] flex-col gap-2 rounded-xl border border-line bg-surface-1 px-4 py-3.5">
      <div className="flex items-center gap-2 text-xs text-ink-faint">
        <span className="h-1.5 w-1.5 rounded-full bg-hue" />
        Focando em
        <span className="flex-1" />
        <label className="relative text-ink-muted underline-offset-2 hover:text-ink hover:underline">
          {task ? 'Trocar tarefa' : 'Escolher tarefa'}
          <select
            value={task ? task.id : ''}
            onChange={(e) => useTimer.getState().setActiveTask(e.target.value || null)}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            <option value="">Sem tarefa</option>
            {open.map((t) => (
              <option key={t.id} value={t.id}>
                {t.text}
              </option>
            ))}
          </select>
        </label>
      </div>
      {task ? (
        <>
          <div className={cn('text-base font-semibold', task.done && 'text-ink-faint line-through')}>
            {task.text}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {task.tags.map((t) => (
              <Tag key={t} name={t} />
            ))}
            <span className="text-xs text-ink-faint">
              {sessions === 0
                ? 'primeira sessão nesta tarefa'
                : `${sessions} ${sessions === 1 ? 'sessão já feita' : 'sessões já feitas'} nesta tarefa`}
            </span>
          </div>
        </>
      ) : (
        <div className="text-ink-muted">
          Sem tarefa. Escolha aqui ou clique em <span className="font-medium text-ink">Focar</span> numa
          tarefa da lista.
        </div>
      )}
    </div>
  )
}

function TodayTrees({ trees }: { trees: number }) {
  const shown = Math.max(6, Math.min(12, trees + 2))
  return (
    <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-ink-faint">
      <span className="flex gap-0.5" aria-hidden="true">
        {Array.from({ length: shown }, (_, i) => (
          <Sprout key={i} size={18} strokeWidth={1.8} className={i < trees ? 'text-ok' : 'text-line'} />
        ))}
      </span>
      {trees} {trees === 1 ? 'árvore' : 'árvores'} hoje · desistir antes do fim seca a árvore
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[10px] border border-line bg-surface-1 px-3.5 py-3">
      <div className="text-xs text-ink-faint">{label}</div>
      <div className="font-mono text-lg font-semibold">{value}</div>
    </div>
  )
}
