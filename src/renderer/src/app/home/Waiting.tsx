import { formatMinutes, useForest, useTasks } from '@/features/focus'
import { useHours } from '@/features/hours'
import { useNewMail } from '@/features/email'
import { isDayOff, isLate } from '@/features/plan'
import { isUrgent, useProposals, validityText } from '@/features/proposals'
import { proposalTotals } from '@shared/proposals'
import { formatMoney } from '@shared/hours'
import { useEffect } from 'react'
import { Button } from '@/components/ui/Button'
import { localDay } from '@/lib/time'
import { useNav } from '../nav-store'
import { toolById, type ToolId } from '../tools'
import { toolHueStyle } from '../tool-hues'
import { listOf, missingDays, missingTitle, shortWeekday } from './home-logic'
import { useHome } from './home-store'
import { Section } from './Section'
import { useUnpushed } from './useUnpushed'
import type { WeekHours } from './useWeekHours'

interface Item {
  /** Muda quando o assunto muda: "Hoje não" esconde este, e não um que chegar depois. */
  key: string
  tool: ToolId
  title: string
  detail: string
  action: string
  run: () => void
}

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

function useWaiting(active: boolean, today: string, week: WeekHours | 'none' | null): Item[] {
  const mail = useNewMail(active)
  const proposals = useProposals((s) => s.proposals)
  const tasks = useTasks((s) => s.tasks)
  const forest = useForest((s) => s.entries)
  const repos = useUnpushed(active)
  const { go } = useNav.getState()
  useEffect(() => {
    if (active && !useProposals.getState().loaded) void useProposals.getState().load()
  }, [active])

  const items: Item[] = []

  const late = tasks.filter((t) => isLate(t, today))
  if (late.length)
    items.push({
      key: `late:${late.map((t) => t.id).join()}`,
      tool: 'plan',
      title: `${plural(late.length, 'atividade ficou', 'atividades ficaram')} de outros dias`,
      detail: late.map((t) => t.text).join('. '),
      action: 'Trazer para hoje',
      run: () => {
        const ids = new Set(late.map((t) => t.id))
        useTasks.setState({
          tasks: useTasks.getState().tasks.map((t) => (ids.has(t.id) ? { ...t, day: today } : t)),
        })
      },
    })

  if (mail.length) {
    const people = [...new Map(mail.map((m) => [m.from.address, m])).values()]
    items.push({
      key: `mail:${mail[0]!.accountId}:${mail[0]!.uid}`,
      tool: 'email',
      title: plural(people.length, 'pessoa escreveu', 'pessoas escreveram'),
      detail: people
        .map((m) => `${m.from.name || m.from.address}: ${m.subject || '(sem assunto)'}`)
        .join('. '),
      action: 'Ler',
      run: () =>
        mail.length === 1 ? useNav.getState().openMail(mail[0]!.accountId, mail[0]!.uid) : go('email'),
    })
  }

  if (week && week !== 'none') {
    const missing = missingDays(today, week.days, isDayOff)
    if (missing.length) {
      const focus = forest
        .filter((e) => e.kind === 'tree' && missing.includes(localDay(new Date(e.date))))
        .reduce((sum, e) => sum + e.minutes, 0)
      items.push({
        key: `hours:${missing.join()}`,
        tool: 'hours',
        title: missingTitle(missing, today),
        detail: [
          missing.length > 1 ? listOf(missing.map(shortWeekday)) : week.project.name,
          focus ? `${formatMinutes(focus)} no Foco` : '',
        ]
          .filter(Boolean)
          .join(', '),
        action: 'Lançar',
        run: () => void launchOn(week, missing.at(-1)!),
      })
    }
  }

  for (const p of proposals.filter((x) => isUrgent(x, today)))
    items.push({
      key: `proposal:${p.id}:${p.validUntil}`,
      tool: 'proposals',
      title: `Proposta ${validityText(p.validUntil, today).toLowerCase()}`,
      detail: [p.title, p.client, formatMoney(proposalTotals(p).total)].filter(Boolean).join(', '),
      action: 'Abrir',
      run: () => {
        useProposals.getState().select(p.id)
        go('proposals')
      },
    })

  const commits = repos.reduce((sum, r) => sum + r.ahead, 0)
  if (commits)
    items.push({
      key: `commits:${repos.map((r) => `${r.path}@${r.ahead}`).join()}`,
      tool: 'projects',
      title: plural(commits, 'commit ainda não enviado', 'commits ainda não enviados'),
      detail:
        repos.length === 1
          ? `${repos[0]!.name}, branch ${repos[0]!.branch}`
          : listOf(repos.map((r) => r.name)),
      action: 'Ver',
      run: () => go('projects'),
    })
  return items
}

/** Abre as Horas no dia pedido, pronto para escrever. */
// eslint-disable-next-line react-refresh/only-export-components
export async function launchOn(week: WeekHours, day: string): Promise<void> {
  await useHours.getState().selectProject(week.project.id)
  await useHours.getState().requestQuickAdd(day)
  useNav.getState().go('hours')
}

/** O que está parado esperando a pessoa, em qualquer ferramenta. */
export function Waiting({
  active,
  today,
  week,
}: {
  active: boolean
  today: string
  week: WeekHours | 'none' | null
}) {
  const hidden = useHome((s) => s.hidden)
  const all = useWaiting(active, today, week)
  const items = all.filter((i) => hidden.day !== today || !hidden.keys.includes(i.key))
  return (
    <Section title="Esperando você" note={items.length ? plural(items.length, 'coisa', 'coisas') : undefined}>
      <ul>
        {items.map((i) => {
          const Icon = toolById(i.tool).icon
          return (
            <li
              key={i.key}
              style={toolHueStyle(i.tool)}
              className="flex min-h-[60px] items-center gap-3.5 border-t border-line py-2 text-[13px]"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 flex-none items-center justify-center rounded-[9px] bg-hue/12 text-hue"
              >
                <Icon size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{i.title}</div>
                <div className="truncate text-xs text-ink-muted" title={i.detail}>
                  {i.detail}
                </div>
              </div>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Hoje não: ${i.title}`}
                onClick={() => useHome.getState().hide(i.key, today)}
              >
                Hoje não
              </Button>
              <Button size="sm" className="min-w-16" onClick={i.run}>
                {i.action}
              </Button>
            </li>
          )
        })}
      </ul>
      {items.length === 0 && (
        <p className="border-t border-line py-4 text-[13px] text-ink-muted">
          {all.length ? 'Nada mais por hoje. O que ficou para depois volta amanhã.' : 'Nada esperando você.'}
        </p>
      )}
    </Section>
  )
}
