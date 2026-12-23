import { useEffect, useMemo, useState } from 'react'
import { Moon } from 'lucide-react'
import { monthOf, tracksHours, type HoursProject } from '@shared/hours'
import { formatMinutes, minutesOn, useForest, useTasks } from '@/features/focus'
import { useHours } from '@/features/hours'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { SectionLabel } from '@/components/ui/Status'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { addDays } from '@/lib/time'
import { toast } from '@/lib/toast'
import { INPUT_BASE } from './Field'
import { dayTitle, mondayOf, nextWorkday, relativeDay } from './plan-logic'
import { usePlan } from './plan-store'
import { readMinutes } from './TaskDialog'

interface Launch {
  on: boolean
  project: string
  time: string
  /** Já existe lançamento igual neste dia (ex.: o foco lançado na hora). */
  already: boolean
}

/** O que foi feito vira lançamento nas Horas, depois de conferido; o que sobrou ganha outro dia. */
export function CloseDayDialog({ day, today, onClose }: { day: string; today: string; onClose: () => void }) {
  // A lista fica como estava ao abrir: marcar "lançada" no meio do caminho não tira a linha da tela.
  const [tasks] = useState(() => useTasks.getState().tasks.filter((t) => t.day === day))
  const done = useMemo(() => tasks.filter((t) => t.done && !t.logged), [tasks])
  const left = useMemo(() => tasks.filter((t) => !t.done), [tasks])
  const [projects, setProjects] = useState<HoursProject[] | null>(null)
  const [rows, setRows] = useState<Record<string, Launch>>({})
  const [moves, setMoves] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const from = day > today ? day : today
  const options = [...new Set([nextWorkday(from), addDays(mondayOf(from), 7)])]
  const first = options[0]!

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { fronts } = usePlan.getState()
      const active = await api.hours
        .config()
        .then((c) => c.projects.filter((p) => p.status === 'active'))
        .catch(() => [] as HoursProject[])
      const preferred =
        active.find((p) => p.id === useHours.getState().projectId)?.id ??
        (active.length === 1 ? active[0]!.id : '')
      const next: Record<string, Launch> = {}
      const seen = new Map<string, Set<string>>()
      for (const t of done) {
        const linked = fronts.find((f) => f.id === t.front)?.hoursProject
        const project = active.some((p) => p.id === linked) ? linked! : preferred
        if (project && !seen.has(project)) {
          const entries = await api.hours.month(project, monthOf(day)).catch(() => [])
          seen.set(
            project,
            new Set(entries.filter((e) => e.date === day).map((e) => e.title.trim().toLowerCase())),
          )
        }
        const already = !!seen.get(project)?.has(t.text.trim().toLowerCase())
        const minutes = minutesOn(useForest.getState().entries, t.id, day) || t.minutes || null
        next[t.id] = {
          on: !!project && !already,
          project,
          time: minutes ? formatMinutes(minutes) : '',
          already,
        }
      }
      if (cancelled) return
      setRows(next)
      setProjects(active)
    })()
    return () => {
      cancelled = true
    }
  }, [day, done])

  const patch = (id: string, x: Partial<Launch>) => setRows((r) => ({ ...r, [id]: { ...r[id]!, ...x } }))
  const chosen = done.filter((t) => rows[t.id]?.on && rows[t.id]?.project)

  const submit = async () => {
    setError('')
    const entries: Array<{ id: string; project: string; title: string; minutes: number | null }> = []
    try {
      for (const t of chosen) {
        const row = rows[t.id]!
        const project = projects!.find((p) => p.id === row.project)!
        const minutes = readMinutes(row.time)
        if (tracksHours(project) && minutes === null) throw new Error(`Diga quanto tempo levou "${t.text}".`)
        entries.push({ id: t.id, project: project.id, title: t.text, minutes })
      }
    } catch (err) {
      setError(errorMessage(err))
      return
    }
    setBusy(true)
    const { update } = useTasks.getState()
    let saved = 0
    try {
      for (const e of entries) {
        await api.hours.addEntry(e.project, { date: day, title: e.title, minutes: e.minutes })
        // Uma por uma: se a próxima falhar, tentar de novo não repete esta.
        update(e.id, { logged: true })
        patch(e.id, { on: false, already: true })
        saved++
      }
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
      return
    }
    for (const t of left) {
      const to = moves[t.id] ?? first
      update(t.id, { day: to || undefined })
    }
    if (saved && useHours.getState().config) void useHours.getState().load()
    toast.success(
      saved
        ? `${saved} ${saved === 1 ? 'atividade lançada' : 'atividades lançadas'} nas Horas`
        : 'Dia fechado',
    )
    onClose()
  }

  return (
    <Modal
      title="Fechar o dia"
      subtitle={dayTitle(day)}
      icon={<Moon size={18} />}
      width="max-w-2xl"
      scroll
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Voltar</Button>
          <Button variant="primary" disabled={busy || !projects} onClick={() => void submit()}>
            {busy
              ? 'Lançando…'
              : chosen.length
                ? `Lançar ${chosen.length} nas Horas e fechar`
                : 'Fechar o dia'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6 pt-1">
        <section>
          <SectionLabel className="mb-1">Vai para as Horas</SectionLabel>
          {done.length === 0 ? (
            <p className="py-1.5 text-[13px] text-ink-muted">Nenhuma atividade feita para lançar.</p>
          ) : projects && projects.length === 0 ? (
            <p className="py-1.5 text-[13px] text-ink-muted">
              Você ainda não tem projeto em andamento nas Horas. Crie um lá para lançar o que fez.
            </p>
          ) : (
            <>
              {done.map((t) => {
                const row = rows[t.id]
                return (
                  <div key={t.id} className="flex min-h-12 items-center gap-3 border-b border-line py-1.5">
                    <input
                      type="checkbox"
                      aria-label={`Lançar "${t.text}"`}
                      checked={!!row?.on}
                      disabled={!row?.project}
                      onChange={(e) => patch(t.id, { on: e.target.checked })}
                      className="h-4 w-4 flex-none accent-[rgb(var(--accent))]"
                    />
                    <span className={cn('min-w-0 flex-1 text-[13px]', !row?.on && 'text-ink-muted')}>
                      <span className="line-clamp-2">{t.text}</span>
                      {row?.already && (
                        <span className="text-xs text-ink-faint">Já está nas Horas deste dia</span>
                      )}
                    </span>
                    <select
                      aria-label={`Projeto de "${t.text}"`}
                      value={row?.project ?? ''}
                      disabled={!row}
                      onChange={(e) => patch(t.id, { project: e.target.value, on: !!e.target.value })}
                      className={cn(INPUT_BASE, 'h-8 w-[170px] flex-none px-2')}
                    >
                      <option value="">Não lançar</option>
                      {(projects ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <input
                      aria-label={`Tempo de "${t.text}"`}
                      value={row?.time ?? ''}
                      disabled={!row}
                      onChange={(e) => patch(t.id, { time: e.target.value })}
                      placeholder="1h30"
                      className={cn(INPUT_BASE, 'h-8 w-20 flex-none px-2 text-right font-mono')}
                    />
                  </div>
                )
              })}
              <p className="pt-2 text-xs text-ink-muted">
                O tempo vem do Foco. Sem foco na atividade, vale a sua estimativa. Confira antes de lançar.
              </p>
            </>
          )}
        </section>

        {left.length > 0 && (
          <section>
            <SectionLabel className="mb-1">Não deu tempo</SectionLabel>
            {left.map((t) => (
              <div key={t.id} className="flex min-h-12 items-center gap-3 border-b border-line py-1.5">
                <span className="line-clamp-2 min-w-0 flex-1 text-[13px]">{t.text}</span>
                <div
                  role="group"
                  aria-label={`Novo dia de "${t.text}"`}
                  className="flex flex-none gap-0.5 rounded-lg bg-surface-2 p-0.5"
                >
                  {[...options, ''].map((d) => {
                    const on = (moves[t.id] ?? first) === d
                    const label = d ? relativeDay(d, today) : 'encaixar'
                    return (
                      <button
                        key={d || 'none'}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setMoves((m) => ({ ...m, [t.id]: d }))}
                        className={cn(
                          'h-7 rounded-md px-2.5 text-xs font-medium first-letter:uppercase',
                          on ? 'bg-surface-1 text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
                        )}
                      >
                        {label[0]!.toUpperCase() + label.slice(1)}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
          </section>
        )}
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
