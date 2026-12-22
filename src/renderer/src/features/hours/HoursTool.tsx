import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, FileDown, Plus, RefreshCw, Square } from 'lucide-react'
import {
  budgetStatus,
  type MonthInfo,
  BILLING_LABEL,
  formatDuration,
  formatMoney,
  monthLabel,
  monthOf,
  shiftMonth,
  summarizeMonth,
  tracksHours,
  type HoursProject,
  type MonthSummary,
} from '@shared/hours'
import { Button, IconButton } from '@/components/ui/Button'
import { useContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { EmptyState } from '@/components/ui/EmptyState'
import { HeaderSelect, PageHeader } from '@/components/ui/PageHeader'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { toast } from '@/lib/toast'
import { approvedHoursFor } from '@shared/proposals'
import { localDay } from '@/lib/time'
import { openSettings } from '@/app/settings-nav'
import { BrandingDialog } from './components/BrandingDialog'
import { CalendarView } from './components/CalendarView'
import { EntryDetail } from './components/EntryDetail'
import { EntryTable } from './components/EntryTable'
import { McpDialog } from './components/McpDialog'
import { ProjectDialog } from './components/ProjectPanel'
import { ReportPreview } from './components/ReportPreview'
import { UpdateHoursDrawer } from './components/UpdateHoursDrawer'
import { currentProject, useHours, type HoursView } from './hours-store'
import { createProject } from './hours-ui'
import { useStopwatch } from './stopwatch-store'

const NEW_PROJECT = '__new__'

type Dialog = 'report' | 'branding' | 'project' | 'mcp' | null

/**
 * Horas: o que foi feito em cada projeto, mês a mês.
 * Projeto e mês ficam no cabeçalho; a tabela ocupa o centro; ajustes do projeto vão para o menu ⋯.
 */
export function HoursTool() {
  const config = useHours((s) => s.config)
  const project = useHours(currentProject)
  const month = useHours((s) => s.month)
  const view = useHours((s) => s.view)
  const entries = useHours((s) => s.entries)
  const months = useHours((s) => s.months)
  const selectedId = useHours((s) => s.selectedId)
  const mcp = useHours((s) => s.mcp)
  const running = useStopwatch((s) => s.running)
  const { setMonth, setView, selectProject } = useHours.getState()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [updating, setUpdating] = useState(false)
  // Abrir um lançamento fecha o "Atualizar horas": os dois usam o mesmo lado da tela.
  useEffect(() => {
    if (selectedId) setUpdating(false)
  }, [selectedId])
  const quickAddRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    void useHours.getState().load()
    // Arquivos mudaram por fora (Claude via MCP, assistente, edição manual): relê.
    return api.hours.onChanged(() => void useHours.getState().load())
  }, [])

  const summary = useMemo(() => (project ? summarizeMonth(project, entries) : null), [project, entries])
  const selected = entries.find((e) => e.id === selectedId) ?? null

  if (!config) return <EmptyState title="Carregando…" />
  if (!project || !summary) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title="Horas" />
        <EmptyState title="Nenhum projeto ainda">
          <p className="max-w-sm">
            Crie um projeto para lançar o que foi feito em cada dia e exportar o mês em PDF.
          </p>
          <Button variant="primary" icon={<Plus size={14} />} onClick={() => void createProject()}>
            Novo projeto
          </Button>
        </EmptyState>
      </div>
    )
  }

  const newEntry = () =>
    void useHours.getState().requestQuickAdd(monthOf(localDay()) === month ? localDay() : `${month}-01`)
  const menu: MenuEntry[] = [
    { label: 'Ajustes do projeto', onSelect: () => setDialog('project') },
    { label: 'Dados do relatório', onSelect: () => setDialog('branding') },
    ...(tracksHours(project) && !running
      ? [{ label: 'Iniciar cronômetro', onSelect: () => useStopwatch.getState().start(project.id) }]
      : []),
    'separator',
    { label: 'Novo projeto', onSelect: () => void createProject() },
    { label: 'Abrir pasta do projeto', onSelect: () => void api.hours.reveal(project.id) },
    { label: 'Conectar um Claude (MCP)', onSelect: () => setDialog('mcp') },
    { label: 'Todos os ajustes das Horas', onSelect: () => openSettings('horas') },
  ]

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Horas"
        context={
          <>
            <HeaderSelect
              label="Projeto"
              value={project.id}
              onChange={(id) => (id === NEW_PROJECT ? void createProject() : void selectProject(id))}
            >
              {config.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.status === 'done' ? ' (concluído)' : ''}
                </option>
              ))}
              <option value={NEW_PROJECT}>+ Novo projeto…</option>
            </HeaderSelect>
            <MonthPicker
              month={month}
              months={months.map((m) => m.month)}
              onChange={(m) => void setMonth(m)}
            />
          </>
        }
        actions={
          <>
            {running && <StopwatchButton project={project} />}
            <IconButton
              label="Exportar PDF"
              className="h-8 w-8 border border-line bg-surface-2"
              onClick={() => setDialog('report')}
            >
              <FileDown size={14} />
            </IconButton>
            <Button
              icon={<RefreshCw size={14} />}
              aria-pressed={updating}
              onClick={() => {
                useHours.getState().select(null)
                setUpdating(true)
              }}
            >
              Atualizar horas
            </Button>
            <Button variant="primary" icon={<Plus size={14} />} onClick={newEntry}>
              Novo lançamento
            </Button>
          </>
        }
        menu={menu}
      />

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
          <Stats project={project} summary={summary} onBilling={() => setDialog('project')} />
          <BudgetBar project={project} months={months} onEdit={() => setDialog('project')} />
          <ViewTabs value={view} onChange={setView} />
          {view === 'table' ? (
            <EntryTable
              ref={quickAddRef}
              project={project}
              month={month}
              entries={entries}
              summary={summary}
            />
          ) : (
            <CalendarView
              project={project}
              month={month}
              entries={entries}
              onAddAt={(date) => void useHours.getState().requestQuickAdd(date)}
            />
          )}
        </div>
        {updating ? (
          <UpdateHoursDrawer
            project={project}
            onClose={() => setUpdating(false)}
            onSources={() => setDialog('project')}
          />
        ) : (
          selected && <EntryDetail project={project} entry={selected} />
        )}
      </div>

      {dialog === 'report' && (
        <ReportPreview
          branding={config.branding}
          project={project}
          month={month}
          entries={entries}
          onClose={() => setDialog(null)}
          onEditBranding={() => setDialog('branding')}
        />
      )}
      {dialog === 'branding' && <BrandingDialog branding={config.branding} onClose={() => setDialog(null)} />}
      {dialog === 'project' && <ProjectDialog project={project} onClose={() => setDialog(null)} />}
      {dialog === 'mcp' && mcp && <McpDialog mcp={mcp} onClose={() => setDialog(null)} />}
    </div>
  )
}

/** ‹ Novembro 2026 ›: clicar no nome lista os meses com lançamentos. */
function MonthPicker({
  month,
  months,
  onChange,
}: {
  month: string
  months: string[]
  onChange: (m: string) => void
}) {
  const current = monthOf(localDay())
  return (
    <div className="flex items-center">
      <IconButton label="Mês anterior" onClick={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft size={16} />
      </IconButton>
      <button
        type="button"
        className="flex h-8 items-center gap-1 rounded-md px-2 text-[13px] font-semibold hover:bg-surface-2"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect()
          const list = [...new Set([current, ...months])].sort().reverse()
          useContextMenu.getState().show(
            rect.left,
            rect.bottom + 4,
            list.map((m) => ({
              label: `${monthLabel(m)}${m === current ? ' (atual)' : ''}`,
              onSelect: () => onChange(m),
            })),
          )
        }}
      >
        {monthLabel(month)}
        <ChevronDown size={13} className="text-ink-faint" />
      </button>
      <IconButton label="Próximo mês" onClick={() => onChange(shiftMonth(month, 1))}>
        <ChevronRight size={16} />
      </IconButton>
    </div>
  )
}

function ViewTabs({ value, onChange }: { value: HoursView; onChange: (v: HoursView) => void }) {
  const items: Array<[HoursView, string]> = [
    ['table', 'Tabela'],
    ['calendar', 'Calendário'],
  ]
  return (
    <div role="tablist" className="flex gap-5 border-b border-line">
      {items.map(([id, label]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          onClick={() => onChange(id)}
          className={cn(
            '-mb-px border-b-2 pb-2 text-[13px]',
            value === id
              ? 'border-accent font-semibold text-ink'
              : 'border-transparent text-ink-muted hover:text-ink',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

/** Uma linha de números (antes eram quatro cartões). Sem horas nem valor fora do modo "por hora". */
function Stats({
  project,
  summary,
  onBilling,
}: {
  project: HoursProject
  summary: MonthSummary
  onBilling: () => void
}) {
  const days = (n: number) => (n === 1 ? 'dia' : 'dias')
  const items: Array<[string, string]> = []
  if (project.billing === 'hourly') {
    items.push([formatDuration(summary.minutes), 'horas'])
    items.push([formatMoney(summary.amount ?? 0), 'no mês'])
  }
  items.push([String(summary.workedDays), `${days(summary.workedDays)} trabalhados`])
  if (summary.vacationDays > 0)
    items.push([String(summary.vacationDays), `${days(summary.vacationDays)} de férias`])
  if (project.billing !== 'hourly' && project.trackHours)
    items.push([formatDuration(summary.minutes), 'horas (só você)'])
  const billing =
    project.billing === 'fixed' && project.fixedAmount !== null
      ? `${BILLING_LABEL.fixed.toLowerCase()} · ${formatMoney(project.fixedAmount)}`
      : BILLING_LABEL[project.billing].toLowerCase()
  return (
    <div className="flex flex-wrap items-baseline gap-x-7 gap-y-1">
      {items.map(([value, label]) => (
        <span key={label}>
          <span className="font-mono text-xl font-semibold">{value}</span>{' '}
          <span className="text-ink-muted">{label}</span>
        </span>
      ))}
      <button
        type="button"
        onClick={onBilling}
        className="text-ink-muted hover:text-ink"
        title="Ajustes do projeto"
      >
        Cobrança: <span className="font-semibold text-ink">{billing}</span>
      </button>
    </div>
  )
}

/** Cronômetro em andamento: ao parar, vira um lançamento de hoje com as horas contadas. */
function StopwatchButton({ project }: { project: HoursProject }) {
  const running = useStopwatch((s) => s.running)
  const [, tick] = useState(0)

  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(timer)
  }, [running])

  if (!running) return null
  const elapsed = Math.floor((Date.now() - running.startedAt) / 60_000)
  return (
    <Button
      icon={<Square size={12} />}
      title="Parar e lançar as horas de hoje"
      className="text-accent"
      onClick={async () => {
        const result = useStopwatch.getState().stop()
        if (!result) return
        const hours = useHours.getState()
        if (result.projectId !== hours.projectId) await hours.selectProject(result.projectId)
        const entry = await hours.addEntry({
          date: localDay(),
          title: 'Sessão cronometrada',
          minutes: result.minutes,
        })
        if (entry) hours.select(entry.id)
      }}
    >
      Parar · {formatDuration(elapsed)}
      <span className="sr-only"> do projeto {project.name}</span>
    </Button>
  )
}

/**
 * Horas lançadas no projeto (todos os meses) contra as orçadas: as do projeto
 * ou, sem elas, a soma das etapas das propostas aprovadas ligadas a ele.
 */
function BudgetBar({
  project,
  months,
  onEdit,
}: {
  project: HoursProject
  months: MonthInfo[]
  onEdit: () => void
}) {
  const [fromProposals, setFromProposals] = useState(0)
  useEffect(() => {
    let alive = true
    void api.proposals
      .load()
      .then((f) => alive && setFromProposals(approvedHoursFor(f.proposals, project.id)))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [project.id])
  const budget = project.budgetHours ?? (fromProposals || null)
  const spent = months.reduce((n, m) => n + m.minutes, 0)
  const status = budgetStatus(spent, budget)
  const warned = useRef<string | null>(null)
  useEffect(() => {
    if (!status || status.level === 'ok') return
    const key = `${project.id}:${status.level}`
    if (warned.current === key) return
    warned.current = key
    toast.info(
      status.level === 'over'
        ? `${project.name} passou das horas orçadas (${formatHours(status.spentHours)} de ${formatHours(status.budgetHours)}).`
        : `${project.name} já usou ${Math.round(status.ratio * 100)}% das horas orçadas.`,
    )
  }, [status?.level, project.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!status) return null
  const pct = Math.round(status.ratio * 100)
  const tone = status.level === 'over' ? 'bg-danger' : status.level === 'warn' ? 'bg-warn' : 'bg-ok'
  return (
    <div
      role="group"
      aria-label="Horas orçadas"
      className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-line bg-surface-1 px-4 py-2.5 text-[13px]"
    >
      <span className="font-semibold">
        {formatHours(status.spentHours)} de {formatHours(status.budgetHours)} orçadas
      </span>
      <span
        aria-hidden="true"
        className="relative h-2 min-w-[140px] flex-1 overflow-hidden rounded-full bg-surface-2"
      >
        <span
          className={cn('absolute inset-y-0 left-0 rounded-full', tone)}
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </span>
      <span
        className={cn(
          'font-mono font-semibold',
          status.level === 'over' ? 'text-danger' : status.level === 'warn' ? 'text-warn' : 'text-ink-muted',
        )}
      >
        {pct}%
      </span>
      <span className="text-xs text-ink-muted">
        {status.level === 'over'
          ? `passou ${formatHours(status.spentHours - status.budgetHours)}`
          : `faltam ${formatHours(status.budgetHours - status.spentHours)}`}
        {project.budgetHours == null && ' · da proposta aprovada'}
      </span>
      <button
        type="button"
        onClick={onEdit}
        className="text-xs text-ink-muted underline-offset-2 hover:underline"
      >
        mudar
      </button>
    </div>
  )
}

/** 12.5 -> "12,5 h" */
function formatHours(h: number): string {
  return `${(Math.round(h * 10) / 10).toLocaleString('pt-BR')} h`
}
