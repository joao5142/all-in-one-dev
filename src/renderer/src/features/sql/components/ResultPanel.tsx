import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, CircleAlert, Copy, Download, Loader2, RefreshCw, TriangleAlert, Undo2 } from 'lucide-react'
import { USER_LIMITS, toCsv, type SqlCell, type SqlConnection, type SqlResult } from '@shared/sql'
import { EXPORT_FORMATS, type ExportFormat } from '@shared/sql-export'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { useSql, type TabRun } from '../sql-store'

const fmtMs = (ms: number): string =>
  ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1).replace('.', ',')} s`

function Cell({ value }: { value: SqlCell }) {
  if (value === null) return <span className="italic text-ink-faint">NULL</span>
  if (typeof value === 'boolean') return <span className="text-hue">{value ? 'true' : 'false'}</span>
  const text = String(value)
  return (
    <span title={text.length > 60 ? text.slice(0, 2000) : undefined}>
      {text.length > 200 ? text.slice(0, 200) + '…' : text}
    </span>
  )
}

/** Resultado da aba: tabela, linhas alteradas ou o erro do banco. */
function PreviewBanner({
  tabId,
  pending,
  conn,
}: {
  tabId: string
  pending: NonNullable<TabRun['pending']>
  conn: SqlConnection
}) {
  const [now, setNow] = useState(Date.now())
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const left = Math.max(0, Math.round((pending.expiresAt - now) / 1000))
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
  const n = pending.affected
  const decide = async (action: 'commit' | 'rollback') => {
    setBusy(true)
    await useSql.getState().finish(tabId, action)
    setBusy(false)
  }
  return (
    <div
      role="alert"
      aria-label="Alteração em prévia"
      className={cn(
        'flex flex-none flex-wrap items-center gap-x-3 gap-y-2 border-b px-3 py-2.5 text-[13px]',
        pending.noWhere || conn.env === 'prod'
          ? 'border-danger/40 bg-danger/10'
          : 'border-warn/40 bg-warn/10',
      )}
    >
      <TriangleAlert
        size={15}
        className={pending.noWhere || conn.env === 'prod' ? 'text-danger' : 'text-warn'}
      />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">
          {n.toLocaleString('pt-BR')} {n === 1 ? 'linha seria alterada' : 'linhas seriam alteradas'} · nada
          foi gravado ainda
        </div>
        <div className="text-xs text-ink-muted">
          {pending.noWhere && <b className="text-danger">Sem WHERE: altera a tabela inteira. </b>}
          As linhas ficam travadas no banco até você decidir. Desfaz sozinha em {clock}.
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        icon={<Undo2 size={12} />}
        disabled={busy}
        onClick={() => void decide('rollback')}
      >
        Desfazer
      </Button>
      <Button
        size="sm"
        variant="hue"
        icon={<Check size={12} />}
        disabled={busy}
        onClick={() => void decide('commit')}
      >
        Confirmar {n.toLocaleString('pt-BR')} {n === 1 ? 'linha' : 'linhas'}
      </Button>
    </div>
  )
}

type View = 'result' | 'messages' | 'plan'

/** Coluna de id ("id", "cliente_id"): número que não faz sentido comparar com barra. */
const isIdLike = (name: string): boolean => /(^|_)(id|codigo|cod|pk)$/i.test(name)

function ResultTable({ result, bars }: { result: SqlResult; bars: boolean }) {
  const numeric = useMemo(
    () =>
      result.columns.map(
        (_, i) =>
          result.rows.length > 0 &&
          result.rows.every(
            (r) => r[i] === null || typeof r[i] === 'number' || /^-?\d+(\.\d+)?$/.test(String(r[i])),
          ),
      ),
    [result],
  )
  // Barras só em colunas numéricas de verdade (não ids) e em resultados pequenos.
  const max = useMemo(
    () =>
      result.columns.map((c, i) => {
        if (!bars || !numeric[i] || isIdLike(c.name) || result.rows.length > 500) return 0
        let m = 0
        for (const r of result.rows) m = Math.max(m, Math.abs(Number(r[i] ?? 0)))
        return m
      }),
    [result, numeric, bars],
  )
  return (
    <table className="min-w-full border-separate border-spacing-0 font-mono text-xs">
      <thead className="sticky top-0 z-1 bg-surface-1">
        <tr>
          <th className="w-10 border-b border-line px-2 py-1.5 text-right font-normal text-ink-faint">#</th>
          {result.columns.map((c, i) => (
            <th
              key={i}
              title={c.type}
              className={cn(
                'whitespace-nowrap border-b border-line px-3 py-1.5 text-left font-semibold',
                numeric[i] && 'text-right',
              )}
            >
              {c.name}
              {c.type && <span className="ml-1.5 font-normal text-ink-faint">{c.type.toLowerCase()}</span>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {result.rows.map((row, r) => (
          <tr key={r} className="hover:bg-surface-2/60">
            <td className="border-b border-line/60 px-2 py-1 text-right text-ink-faint">{r + 1}</td>
            {row.map((v, i) => (
              <td
                key={i}
                className={cn(
                  'max-w-[360px] truncate whitespace-nowrap border-b border-line/60 px-3 py-1',
                  numeric[i] && 'text-right tabular-nums',
                )}
              >
                {max[i] > 0 && v !== null ? (
                  <span className="flex items-center justify-end gap-2.5">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-[72px] flex-none overflow-hidden rounded-full bg-surface-2"
                    >
                      <span
                        className="block h-full rounded-full bg-hue/60"
                        style={{ width: `${Math.max(2, (Math.abs(Number(v)) / max[i]) * 100)}%` }}
                      />
                    </span>
                    <span className="min-w-[3ch]">{fmtNumber(v)}</span>
                  </span>
                ) : numeric[i] ? (
                  <Cell
                    value={typeof v === 'number' && !isIdLike(result.columns[i].name) ? fmtNumber(v) : v}
                  />
                ) : (
                  <Cell value={v} />
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** 1413 -> "1.413", 7.05 -> "7,05" (ids ficam como estão). */
function fmtNumber(v: SqlCell): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return String(v)
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 6 })
}

function ExportMenu({ result, name }: { result: SqlResult; name: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [open])
  const save = async (format: ExportFormat): Promise<void> => {
    setOpen(false)
    try {
      const file = await api.sql.exportResult(format, { columns: result.columns, rows: result.rows }, name)
      if (file) toast.success(`Exportado: ${file}`)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  return (
    <div ref={box} className="relative">
      <Button
        size="sm"
        variant="ghost"
        icon={<Download size={12} />}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Exportar
      </Button>
      {open && (
        <div
          role="menu"
          aria-label="Exportar como"
          className="absolute right-0 top-[calc(100%+4px)] z-20 w-[230px] rounded-lg border border-line bg-surface-1 p-1 shadow-lg"
        >
          {EXPORT_FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="menuitem"
              onClick={() => void save(f.id)}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-surface-2"
            >
              <span className="flex-1">{f.label}</span>
              <span className="font-mono text-[11px] text-ink-faint">.{f.ext}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function ResultPanel({
  tabId,
  run,
  conn,
  title,
  onPlan,
}: {
  tabId: string
  run: TabRun
  conn: SqlConnection
  title: string
  onPlan: () => void
}) {
  const [height, setHeight] = useState(300)
  const [view, setView] = useState<View>('result')
  const result = run.result
  const hasTable = Boolean(result && result.columns.length > 0)
  const messages = [...(run.error ? [run.error] : []), ...(result?.messages ?? [])]

  // Rodou de novo: volta para o resultado (ou mensagens, se não veio tabela).
  useEffect(() => {
    if (run.running) return
    if (view === 'plan') return
    setView(run.error || (result && result.columns.length === 0) ? 'messages' : 'result')
  }, [run.running]) // eslint-disable-line react-hooks/exhaustive-deps

  const tabBtn = (id: View, label: string, extra?: () => void) => (
    <button
      type="button"
      role="tab"
      aria-selected={view === id}
      onClick={() => {
        setView(id)
        extra?.()
      }}
      className={cn(
        '-mb-px h-full border-b-2 px-2.5 text-[13px]',
        view === id
          ? 'border-hue font-semibold text-ink'
          : 'border-transparent text-ink-muted hover:text-ink',
      )}
    >
      {label}
    </button>
  )

  return (
    <section aria-label="Resultado" style={{ height }} className="relative flex flex-none flex-col">
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Ajustar altura do resultado"
        tabIndex={0}
        onPointerDown={(e) => {
          const startY = e.clientY
          const start = height
          const move = (ev: PointerEvent): void =>
            setHeight(Math.min(window.innerHeight - 260, Math.max(120, start - (ev.clientY - startY))))
          const up = (): void => {
            window.removeEventListener('pointermove', move)
            window.removeEventListener('pointerup', up)
          }
          window.addEventListener('pointermove', move)
          window.addEventListener('pointerup', up)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') setHeight((h) => h + 24)
          if (e.key === 'ArrowDown') setHeight((h) => Math.max(120, h - 24))
        }}
        className="absolute -top-1 left-0 right-0 z-10 h-2 cursor-row-resize"
      />
      {run.pending && <PreviewBanner tabId={tabId} pending={run.pending} conn={conn} />}
      {run.notice && !run.pending && (
        <div
          role="status"
          className="flex-none border-b border-line bg-surface-1 px-3 py-1.5 text-xs font-medium text-ink"
        >
          {run.notice}
        </div>
      )}
      <div className="flex h-9 flex-none items-center gap-2 border-b border-line px-2 text-xs text-ink-muted">
        <div role="tablist" aria-label="Resultado da aba" className="flex h-full items-stretch">
          {tabBtn('result', 'Resultado')}
          {tabBtn('messages', messages.length ? `Mensagens (${messages.length})` : 'Mensagens')}
          {tabBtn('plan', 'Plano', () => !run.plan && onPlan())}
        </div>
        {run.running ? (
          <span className="inline-flex items-center gap-1.5">
            <Loader2 size={12} className="animate-spin" /> Rodando…
          </span>
        ) : result ? (
          <>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 font-semibold',
                run.wrote ? 'bg-warn/15 text-warn' : 'bg-ok/12 text-ok',
              )}
            >
              {hasTable
                ? `${result.rows.length.toLocaleString('pt-BR')} ${result.rows.length === 1 ? 'linha' : 'linhas'}`
                : run.pending
                  ? 'Prévia'
                  : run.wrote
                    ? `${(result.affected ?? 0).toLocaleString('pt-BR')} ${result.affected === 1 ? 'linha alterada' : 'linhas alteradas'}`
                    : 'Pronto'}
            </span>
            <span>{fmtMs(result.ms)}</span>
            {run.wrote && (
              <span className="inline-flex items-center gap-1 text-warn">
                <TriangleAlert size={12} /> alterou dados em{' '}
                {conn.env === 'prod' ? 'produção' : conn.env === 'staging' ? 'homologação' : conn.env}
              </span>
            )}
            {result.truncated && (
              <span className="text-warn">
                mostrando as {USER_LIMITS.rows.toLocaleString('pt-BR')} primeiras: use LIMIT/OFFSET
              </span>
            )}
          </>
        ) : null}
        <span className="flex-1" />
        {result && hasTable && view === 'result' && (
          <>
            <Button
              size="sm"
              variant="ghost"
              icon={<Copy size={12} />}
              onClick={() => void copyText(toCsv(result), 'Resultado copiado em CSV')}
            >
              Copiar CSV
            </Button>
            <ExportMenu result={result} name={title} />
          </>
        )}
        {view === 'plan' && run.plan && !run.plan.running && (
          <Button size="sm" variant="ghost" icon={<RefreshCw size={12} />} onClick={onPlan}>
            Ver de novo
          </Button>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {view === 'result' &&
          (run.error ? (
            <ErrorBox text={run.error} />
          ) : result && hasTable ? (
            <ResultTable result={result} bars />
          ) : result ? (
            <div className="p-3 text-xs text-ink-muted">Sem linhas para mostrar. Veja as mensagens.</div>
          ) : (
            <div className="p-3 text-xs text-ink-muted">Ctrl+Enter roda a seleção, ou tudo.</div>
          ))}
        {view === 'messages' && (
          <div className="flex flex-col gap-1 p-3 font-mono text-xs text-ink-muted">
            {run.error && <ErrorBox text={run.error} />}
            {(result ? (result.messages.length ? result.messages : ['Comando executado.']) : []).map(
              (m, i) => (
                <div key={i}>{m}</div>
              ),
            )}
            {!run.error && !result && <div>Nada rodou ainda nesta aba.</div>}
          </div>
        )}
        {view === 'plan' &&
          (!run.plan || run.plan.running ? (
            <div className="flex items-center gap-1.5 p-3 text-xs text-ink-muted">
              <Loader2 size={12} className="animate-spin" /> Lendo o plano…
            </div>
          ) : run.plan.error ? (
            <ErrorBox text={run.plan.error} />
          ) : run.plan.result ? (
            <ResultTable result={run.plan.result} bars={false} />
          ) : null)}
      </div>
    </section>
  )
}

function ErrorBox({ text }: { text: string }) {
  return (
    <div
      role="alert"
      className="m-3 flex gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2.5 font-sans text-[13px] text-danger"
    >
      <CircleAlert size={15} className="mt-0.5 flex-none" />
      <span className="whitespace-pre-wrap">{text}</span>
    </div>
  )
}
