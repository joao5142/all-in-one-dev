import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, GitCommitHorizontal, Loader2, RefreshCw, Sparkles, SquareTerminal, X } from 'lucide-react'
import { dayLabel, formatDuration, parseDuration, type HoursProject } from '@shared/hours'
import type { HoursUpdateDay, HoursUpdateDraft } from '@shared/hours-update'
import { Button, IconButton } from '@/components/ui/Button'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { useHours } from '../hours-store'
import { FIELD } from './CommitInput'

interface Row extends HoursUpdateDay {
  on: boolean
  duration: string
}

type Phase = 'loading' | 'writing' | 'ready' | 'saving' | 'error'

const MONTH = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']

const parts = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return { y, m, d }
}

/** "15 a 22 de dez" ou "28 de nov a 3 de dez". */
function rangeLabel(since: string, until: string): string {
  const a = parts(since)
  const b = parts(until)
  if (since === until) return `${a.d} de ${MONTH[a.m - 1]}`
  if (a.m === b.m && a.y === b.y) return `${a.d} a ${b.d} de ${MONTH[b.m - 1]}`
  return `${a.d} de ${MONTH[a.m - 1]} a ${b.d} de ${MONTH[b.m - 1]}`
}

function minutesOf(text: string): number | null {
  try {
    return parseDuration(text)
  } catch {
    return null
  }
}

/**
 * Atualizar horas, guiado: o app levanta os dias desde o último lançamento (commits e Claude Code),
 * o assistente escreve só títulos e descrições, e nada é gravado antes de "Gravar N dias".
 */
export function UpdateHoursDrawer({
  project,
  onClose,
  onSources,
}: {
  project: HoursProject
  onClose: () => void
  onSources: () => void
}) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [error, setError] = useState('')
  const [draft, setDraft] = useState<HoursUpdateDraft | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [note, setNote] = useState('')
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    void start()
    return () => {
      alive.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])

  async function start() {
    setPhase('loading')
    setError('')
    setNote('')
    try {
      const d = await api.hours.updateDraft(project.id)
      if (!alive.current) return
      setDraft(d)
      setRows(d.days.map((day) => ({ ...day, on: true, duration: formatDuration(day.minutes) })))
      if (!d.canWrite) {
        if (d.days.length > 0) setNote('Sem chave do OpenRouter: os títulos vêm das mensagens dos commits.')
        setPhase('ready')
        return
      }
      setPhase('writing')
      try {
        const written = await api.hours.updateWrite(d.token)
        if (!alive.current) return
        const byDate = new Map(written.days.map((w) => [w.date, w]))
        setRows((current) =>
          current.map((r) => {
            const w = byDate.get(r.date)
            return w ? { ...r, title: w.title, details: w.details } : r
          }),
        )
        setNote(
          `Títulos e descrições escritos por ${written.model.split('/').pop()}. Dias e fontes vêm direto dos commits e do Claude Code.`,
        )
      } catch (err) {
        if (alive.current)
          setNote(
            `O assistente não conseguiu escrever (${errorMessage(err)}). Ficaram os títulos dos commits.`,
          )
      }
      if (alive.current) setPhase('ready')
    } catch (err) {
      if (!alive.current) return
      setError(errorMessage(err))
      setPhase('error')
    }
  }

  const chosen = rows.filter((r) => r.on)
  const minutes = useMemo(() => chosen.reduce((sum, r) => sum + (minutesOf(r.duration) ?? 0), 0), [chosen])
  const n = chosen.length
  const days = `${n} ${n === 1 ? 'dia' : 'dias'}`

  const patch = (date: string, change: Partial<Row>) =>
    setRows((current) => current.map((r) => (r.date === date ? { ...r, ...change } : r)))

  async function save() {
    if (!draft || n === 0) return
    const bad = chosen.find((r) => draft.tracksHours && r.duration.trim() && minutesOf(r.duration) === null)
    if (bad) {
      toast.error(`${dayLabel(bad.date)}: horas inválidas. Use 7h, 7:30 ou 7,5.`)
      return
    }
    setPhase('saving')
    try {
      const result = await api.hours.updateSave(
        draft.token,
        chosen.map((r) => ({
          date: r.date,
          title: r.title.trim(),
          details: r.details.trim(),
          duration: draft.tracksHours ? r.duration : '',
        })),
      )
      await useHours.getState().load()
      if (result.created > 0) {
        const last = chosen.at(-1)!.date
        await useHours.getState().setMonth(last.slice(0, 7))
        toast.success(
          `${result.created} ${result.created === 1 ? 'dia gravado' : 'dias gravados'} em ${draft.projectName}` +
            (result.errors.length ? ` · ${result.errors.length} com erro` : ''),
        )
        for (const e of result.errors) toast.error(e)
        onClose()
      } else {
        toast.error(result.errors.join(' · ') || 'Nada foi gravado.')
        setPhase('ready')
      }
    } catch (err) {
      toast.error(errorMessage(err))
      setPhase('ready')
    }
  }

  const busy = phase === 'loading' || phase === 'saving'

  return (
    <ResizablePane
      as="aside"
      id="hours.update"
      side="right"
      label="atualizar horas"
      defaultSize={480}
      min={380}
      max={720}
      aria-label={`Atualizar horas · ${project.name}`}
      className="flex h-full flex-col border-l border-line bg-bg"
    >
      <div className="flex items-center gap-2.5 border-b border-line px-5 py-4">
        <RefreshCw size={16} className="flex-none text-hue-hours" />
        <h3 className="min-w-0 flex-1 truncate text-[15px] font-semibold">
          Atualizar horas · {project.name}
        </h3>
        <IconButton label="Fechar" onClick={onClose}>
          <X size={16} />
        </IconButton>
      </div>

      {phase === 'loading' && (
        <div className="flex flex-col gap-2 px-5 py-4 text-sm text-ink-muted">
          <span className="flex items-center gap-2">
            <Loader2 size={14} className="animate-spin text-hue-hours" />
            Lendo commits e sessões do Claude Code desde o último lançamento…
          </span>
        </div>
      )}

      {phase === 'error' && (
        <div className="flex flex-col items-start gap-3 px-5 py-4 text-sm">
          <p role="alert" className="text-danger">
            {error}
          </p>
          <Button onClick={() => void start()}>Tentar de novo</Button>
        </div>
      )}

      {draft && phase !== 'loading' && phase !== 'error' && (
        <>
          <div className="flex flex-col gap-3 border-b border-line px-5 py-3.5">
            <div>
              <div className="text-xs text-ink-faint">Período</div>
              <div className="text-sm font-medium">
                {draft.since > draft.until ? (
                  'Nada a levantar'
                ) : (
                  <>
                    {rangeLabel(draft.since, draft.until)}{' '}
                    <span className="font-normal text-ink-faint">
                      ·{' '}
                      {draft.lastEntry
                        ? `depois do último lançamento (${dayLabel(draft.lastEntry)})`
                        : 'sem lançamentos antes'}
                    </span>
                  </>
                )}
              </div>
            </div>
            {draft.sources.length > 0 && (
              <div>
                <div className="text-xs text-ink-faint">Fontes</div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {draft.sources.map((s) => (
                    <span
                      key={s.kind + s.label}
                      className="inline-flex h-6 items-center gap-1.5 rounded-full bg-surface-2 px-2 text-xs"
                    >
                      {s.kind === 'git' ? (
                        <GitCommitHorizontal size={12} className="text-ink-muted" />
                      ) : (
                        <SquareTerminal size={12} className="text-ink-muted" />
                      )}
                      {s.label} · {s.count}{' '}
                      {s.kind === 'git'
                        ? s.count === 1
                          ? 'commit'
                          : 'commits'
                        : s.count === 1
                          ? 'sessão'
                          : 'sessões'}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {phase === 'writing' ? (
              <p className="flex items-center gap-2 text-xs text-ink-muted">
                <Sparkles size={12} className="text-hue-hours" />
                O assistente está escrevendo títulos e descrições…
                <Loader2 size={12} className="animate-spin" />
              </p>
            ) : (
              note && <p className="text-xs text-ink-faint">{note}</p>
            )}
            {draft.warnings.length > 0 && (
              <details className="text-xs text-ink-muted">
                <summary className="cursor-pointer">
                  {draft.warnings.length} {draft.warnings.length === 1 ? 'aviso' : 'avisos'} das fontes
                </summary>
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-4">
                  {draft.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <button type="button" className="mt-1 underline" onClick={onSources}>
                  Ajustes do projeto
                </button>
              </details>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-5 py-3.5">
            {rows.length === 0 && (
              <div className="flex flex-col items-start gap-2 py-6 text-sm text-ink-muted">
                {draft.since > draft.until ? (
                  <p>Em dia: o último lançamento já é de hoje.</p>
                ) : (
                  <>
                    <p>
                      Nenhum commit ou sessão do Claude Code entre {rangeLabel(draft.since, draft.until)}.
                    </p>
                    {draft.sources.length === 0 && (
                      <Button onClick={onSources}>Ligar repositórios ao projeto</Button>
                    )}
                  </>
                )}
              </div>
            )}
            {rows.map((r) => (
              <DayCard
                key={r.date}
                row={r}
                tracksHours={draft.tracksHours}
                pending={phase === 'writing'}
                onChange={(change) => patch(r.date, change)}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 border-t border-line bg-surface-1 px-5 py-3.5">
            <span className="flex-1 text-sm text-ink-muted">
              {days}
              {draft.tracksHours && minutes > 0 ? ` · ${formatDuration(minutes)}` : ''}
            </span>
            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              icon={phase === 'saving' ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
              disabled={n === 0 || busy || phase === 'writing'}
              onClick={() => void save()}
            >
              {n === 1 ? 'Gravar 1 dia' : `Gravar ${days}`}
            </Button>
          </div>
        </>
      )}
    </ResizablePane>
  )
}

function DayCard({
  row,
  tracksHours,
  pending,
  onChange,
}: {
  row: Row
  tracksHours: boolean
  pending: boolean
  onChange: (change: Partial<Row>) => void
}) {
  const label = dayLabel(row.date)
  const meta = [
    row.commits ? `${row.commits} ${row.commits === 1 ? 'commit' : 'commits'}` : '',
    row.requests ? `${row.requests} ${row.requests === 1 ? 'pedido' : 'pedidos'} ao Claude Code` : '',
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div
      data-day={row.date}
      className={cn(
        'flex gap-2.5 rounded-xl border border-line bg-surface-1 p-3 transition-opacity',
        !row.on && 'opacity-55',
      )}
    >
      <input
        type="checkbox"
        checked={row.on}
        onChange={(e) => onChange({ on: e.target.checked })}
        aria-label={`Lançar ${label}`}
        className="mt-0.5 size-4 flex-none accent-[rgb(var(--accent))]"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold">{label}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-ink-faint">{meta}</span>
          {tracksHours && (
            <input
              value={row.duration}
              onChange={(e) => onChange({ duration: e.target.value })}
              aria-label={`Horas de ${label}`}
              placeholder="8h"
              className={cn(FIELD, 'h-7 w-16 text-center font-mono text-xs')}
            />
          )}
        </div>
        <input
          value={row.title}
          onChange={(e) => onChange({ title: e.target.value })}
          aria-label={`Título de ${label}`}
          className={cn(FIELD, 'h-8 w-full text-sm', pending && 'text-ink-faint')}
        />
        <textarea
          value={row.details}
          onChange={(e) => onChange({ details: e.target.value })}
          aria-label={`Descrição de ${label}`}
          rows={Math.min(6, Math.max(2, row.details.split('\n').length))}
          className={cn(
            'w-full resize-y rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs leading-relaxed text-ink-muted',
            pending && 'text-ink-faint',
          )}
        />
      </div>
    </div>
  )
}
