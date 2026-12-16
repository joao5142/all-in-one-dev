import { useEffect, useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import { monthLabel, monthOf, summarizeMonth, type HoursProject } from '@shared/hours'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { SectionLabel } from '@/components/ui/Status'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { formatClock, localDay, relativeTime } from '@/lib/time'
import { useAssistant } from '@/features/assistant'
import {
  computeStreak,
  TaskList,
  useFocusSettings,
  useForest,
  useRemaining,
  useTimer,
} from '@/features/focus'
import { useHours } from '@/features/hours'
import { useNav } from './nav-store'
import { toolByArea } from './tools'

const CARD = 'flex flex-col gap-3 rounded-xl border border-line bg-surface-1 p-4'

/** Início: responde "o que faço agora?" — tarefas, o mês nas Horas, o foco e uma pergunta rápida. */
export function Home() {
  const today = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <main className="flex h-full flex-col">
      <PageHeader title={today.charAt(0).toUpperCase() + today.slice(1)} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-8 px-6 py-6">
          <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-8">
            <section className="flex flex-col gap-1">
              <SectionLabel>Tarefas</SectionLabel>
              <TaskList limit={8} quickAdd />
            </section>
            <Recents />
          </div>
          <div className="flex min-w-0 flex-[2_1_300px] flex-col gap-4">
            <MonthCard />
            <FocusCard />
            <AskCard />
          </div>
        </div>
      </div>
    </main>
  )
}

function Recents() {
  const recents = useNav((s) => s.recents)
  const openFile = useNav((s) => s.openFile)
  return (
    <section className="flex flex-col gap-1">
      <SectionLabel>Continuar de onde parou</SectionLabel>
      {recents.length === 0 && (
        <p className="py-2 text-ink-faint">Os arquivos que você abrir aparecem aqui.</p>
      )}
      <ul className="flex flex-col">
        {recents.slice(0, 6).map((r) => (
          <li key={`${r.area}:${r.path}`}>
            <button
              type="button"
              onClick={() => openFile(r.area, r.path)}
              className="flex min-h-[40px] w-full items-center gap-3 border-b border-line px-1 text-left hover:text-accent"
            >
              <span className="min-w-0 flex-1 truncate">{r.path.split('/').pop()}</span>
              <span className="flex-none text-xs text-ink-faint">
                {toolByArea(r.area).label} · {relativeTime(r.openedAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

interface MonthState {
  project: HoursProject
  days: number
  todayDone: boolean
}

/** O mês do projeto em andamento: quantos dias têm lançamento e se hoje já foi lançado. */
function MonthCard() {
  const active = useNav((s) => s.tool === 'home')
  const [state, setState] = useState<MonthState | null | 'none'>(null)
  const month = monthOf(localDay())

  useEffect(() => {
    if (!active) return
    let cancelled = false
    void (async () => {
      try {
        const config = await api.hours.config()
        const preferred = useHours.getState().projectId
        const project =
          config.projects.find((p) => p.id === preferred && p.status === 'active') ??
          config.projects.find((p) => p.status === 'active')
        if (!project) return !cancelled && setState('none')
        const entries = await api.hours.month(project.id, month)
        const today = localDay()
        if (!cancelled) {
          setState({
            project,
            days: summarizeMonth(project, entries).workedDays,
            todayDone: entries.some((e) => e.date <= today && (e.endDate ?? e.date) >= today),
          })
        }
      } catch {
        if (!cancelled) setState('none')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [active, month])

  const go = useNav((s) => s.go)
  if (state === null) return <section className={CARD} aria-busy="true" />
  if (state === 'none') {
    return (
      <section className={CARD}>
        <SectionLabel>Horas</SectionLabel>
        <p className="text-ink-muted">Nenhum projeto em andamento.</p>
        <div>
          <Button onClick={() => go('hours')}>Abrir Horas</Button>
        </div>
      </section>
    )
  }
  return (
    <section className={CARD}>
      <SectionLabel>
        {monthLabel(month)} · {state.project.name}
      </SectionLabel>
      <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
        <span>
          <span className="font-mono text-xl font-semibold">{state.days}</span>{' '}
          <span className="text-ink-muted">{state.days === 1 ? 'dia lançado' : 'dias lançados'}</span>
        </span>
        <span className={state.todayDone ? 'text-ok' : 'text-warn'}>
          {state.todayDone ? 'hoje lançado' : 'hoje ainda não'}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant={state.todayDone ? 'default' : 'primary'}
          onClick={async () => {
            await useHours.getState().selectProject(state.project.id)
            await useHours.getState().requestQuickAdd(localDay())
            go('hours')
          }}
        >
          Lançar hoje
        </Button>
        <Button
          onClick={() => {
            const assistant = useAssistant.getState()
            assistant.newChat()
            assistant.setDraft(
              `Monte o que eu fiz hoje no projeto ${state.project.name} (commits e sessões do Claude Code) e proponha o lançamento nas Horas.`,
            )
            go('assistant')
          }}
        >
          Pedir ao assistente
        </Button>
      </div>
    </section>
  )
}

function FocusCard() {
  const status = useTimer((s) => s.status)
  const remaining = useRemaining()
  const entries = useForest((s) => s.entries)
  const minutes = useFocusSettings((s) => s.focusMinutes)
  const go = useNav((s) => s.go)
  const streak = computeStreak(entries)
  return (
    <section className={CARD}>
      <SectionLabel>Foco</SectionLabel>
      <div className="flex items-baseline gap-3">
        <span className={cn('font-mono text-xl font-semibold', status === 'running' && 'text-accent')}>
          {formatClock(remaining)}
        </span>
        <span className="text-ink-muted">
          sequência de {streak} {streak === 1 ? 'dia' : 'dias'}
        </span>
      </div>
      <div>
        {status === 'idle' ? (
          <Button
            onClick={() => {
              useTimer.getState().start(minutes)
              go('focus')
            }}
          >
            Começar foco
          </Button>
        ) : (
          <Button onClick={() => go('focus')}>Abrir o foco</Button>
        )}
      </div>
    </section>
  )
}

/** Pergunta rápida: abre uma conversa nova no Assistente e já envia. */
function AskCard() {
  const [text, setText] = useState('')
  const go = useNav((s) => s.go)
  return (
    <section className={CARD}>
      <SectionLabel>Perguntar ao assistente</SectionLabel>
      <form
        className="flex items-center gap-2 rounded-lg border border-line bg-bg pl-3 pr-1"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          const assistant = useAssistant.getState()
          assistant.newChat()
          void assistant.send(text)
          setText('')
          go('assistant')
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Pergunta ao assistente"
          placeholder="O que eu fiz nesta semana?"
          className="h-9 min-w-0 flex-1 bg-transparent outline-hidden placeholder:text-ink-faint"
        />
        <button
          type="submit"
          aria-label="Enviar"
          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:text-accent"
        >
          <SendHorizontal size={15} />
        </button>
      </form>
    </section>
  )
}
