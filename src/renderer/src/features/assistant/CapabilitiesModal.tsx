import type { CSSProperties, ReactNode } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  CalendarClock,
  Briefcase,
  CircleSlash,
  Code2,
  GitBranch,
  ShieldCheck,
  Sparkles,
  TerminalSquare,
  type LucideIcon,
  Braces,
} from 'lucide-react'
import {
  CAPABILITY_GROUPS,
  CAPABILITY_LIMITS,
  capabilityState,
  type CapabilityContext,
  type CapabilityGroup,
} from '@shared/assistant-capabilities'
import { useNav } from '@/app/nav-store'
import type { ToolId } from '@/app/tools'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { openSettings } from '@/app/settings-nav'
import { cn } from '@/lib/cn'
import { useAssistant } from './assistant-store'
import { useCapabilities } from './capabilities-store'

/** Ícone e cor de cada grupo: os mesmos das telas a que ele se refere. */
const LOOK: Record<string, { icon: LucideIcon; hue: string }> = {
  biblioteca: { icon: BookOpenText, hue: 'notes' },
  horas: { icon: CalendarClock, hue: 'hours' },
  propostas: { icon: Briefcase, hue: 'proposals' },
  projetos: { icon: GitBranch, hue: 'projects' },
  repos: { icon: Code2, hue: 'code' },
  'claude-code': { icon: TerminalSquare, hue: 'assistant' },
  'snippets-tarefas': { icon: Braces, hue: 'focus' },
}
const hueStyle = (hue: string): CSSProperties => ({ '--hue': `var(--hue-${hue})` }) as CSSProperties

/** Painel "O que o assistente faz": áreas ligadas e desligadas, exemplos e o que ele não faz. */
export function CapabilitiesModal() {
  const { open, refused, hide } = useCapabilities()
  const status = useAssistant((s) => s.status)
  if (!open) return null
  const ctx: CapabilityContext = {
    repos: status?.settings.readRoots.length ?? 0,
    claudeCode: Boolean(status?.settings.claudeCode && status.claudeCodeDir),
    projects: status?.projects ?? 0,
  }
  const on = CAPABILITY_GROUPS.filter((g) => capabilityState(g, ctx).on).length
  const ask = (text: string) => {
    useAssistant.getState().setDraft(text)
    hide()
  }
  const goTo = (tool: string) => {
    hide()
    useNav.getState().go(tool as ToolId)
  }
  const enable = (group: CapabilityGroup) => {
    hide()
    if (group.needs === 'projects') useNav.getState().go('projects')
    else openSettings('assistente')
  }

  return (
    <Modal
      title="O que o assistente faz"
      onClose={hide}
      width="max-w-[940px]"
      footer={
        <Button variant="primary" onClick={hide}>
          Fechar
        </Button>
      }
    >
      <div className="-mx-5 flex max-h-[70vh] flex-col gap-5 overflow-y-auto px-5 pb-1 text-[13px]">
        {refused && (
          <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-2/60 p-3.5">
            <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-hue/15 text-hue">
              <CircleSlash size={17} />
            </span>
            <div className="min-w-0">
              <div className="font-semibold">Isso ele não faz</div>
              <div className="truncate text-ink-muted">“{refused}”</div>
              <div className="mt-0.5 text-xs text-ink-faint">
                Abaixo está o que ele faz. Em “Fora do alcance” você vê em que tela fazer o resto.
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Pill>
            <span className="font-semibold text-ink">{on}</span> de {CAPABILITY_GROUPS.length} áreas ligadas
          </Pill>
          <Pill>
            <ShieldCheck size={12} className="text-ok" /> Só altera a biblioteca
          </Pill>
          <Pill>Repositórios e Claude Code: só leitura</Pill>
          <span className="ml-auto text-ink-faint">Clique num exemplo para colocá-lo na caixa de texto.</span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {CAPABILITY_GROUPS.map((group) => {
            const state = capabilityState(group, ctx)
            const look = LOOK[group.id] ?? { icon: Sparkles, hue: 'assistant' }
            const Icon = look.icon
            return (
              <section
                key={group.id}
                aria-label={group.title}
                style={hueStyle(look.hue)}
                className={cn(
                  'flex flex-col gap-3 rounded-xl border p-4 transition-colors',
                  state.on
                    ? 'border-line bg-bg hover:border-hue/40'
                    : 'border-dashed border-line bg-transparent',
                )}
              >
                <header className="flex items-start gap-3">
                  <span
                    className={cn(
                      'flex h-9 w-9 flex-none items-center justify-center rounded-lg',
                      state.on ? 'bg-hue/15 text-hue' : 'bg-surface-2 text-ink-faint',
                    )}
                  >
                    <Icon size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className={cn('font-semibold leading-tight', !state.on && 'text-ink-muted')}>
                      {group.title}
                    </h3>
                    <div className="text-xs text-ink-faint">{group.access}</div>
                  </div>
                  <span
                    className={cn(
                      'inline-flex flex-none items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium',
                      state.on ? 'bg-ok/10 text-ok' : 'bg-surface-2 text-ink-muted',
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 rounded-full', state.on ? 'bg-ok' : 'bg-ink-faint')} />
                    {state.on ? 'ligado' : 'desligado'}
                  </span>
                </header>

                <ul className="flex flex-col gap-1.5">
                  {group.items.map((item) => (
                    <li
                      key={item}
                      className={cn('flex gap-2 leading-snug', state.on ? 'text-ink' : 'text-ink-muted')}
                    >
                      <span
                        className={cn(
                          'mt-[7px] h-1 w-1 flex-none rounded-full',
                          state.on ? 'bg-hue' : 'bg-ink-faint',
                        )}
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                {state.on ? (
                  <div className="mt-auto flex flex-col gap-1.5 border-t border-line pt-3">
                    <span className="text-[11px] font-semibold text-ink-faint">Experimente</span>
                    <div className="flex flex-wrap gap-1.5">
                      {group.examples.map((example) => (
                        <button
                          key={example}
                          type="button"
                          onClick={() => ask(example)}
                          className="group inline-flex items-center gap-1 rounded-lg border border-line bg-surface-1 py-1 pl-2.5 pr-2 text-left text-xs text-ink-muted transition-colors hover:border-hue/50 hover:bg-hue/10 hover:text-ink"
                        >
                          {example}
                          <ArrowUpRight
                            size={12}
                            className="flex-none text-ink-faint transition-colors group-hover:text-hue"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="mt-auto flex items-center gap-2 border-t border-dashed border-line pt-3">
                    <span className="min-w-0 flex-1 text-xs text-ink-faint">{state.hint}</span>
                    <Button size="sm" variant="outline" onClick={() => enable(group)}>
                      {group.needs === 'projects' ? 'Abrir Projetos' : 'Abrir Ajustes'}
                    </Button>
                  </div>
                )}
              </section>
            )
          })}
        </div>

        <section aria-label="Fora do alcance" className="rounded-xl bg-surface-2/50 p-4">
          <div className="mb-3 flex items-center gap-2">
            <CircleSlash size={15} className="text-ink-faint" />
            <h3 className="font-semibold">Fora do alcance</h3>
            <span className="text-xs text-ink-faint">de propósito, para ele não mexer no que não deve</span>
          </div>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-2 md:grid-cols-2">
            {CAPABILITY_LIMITS.map((limit) => (
              <li key={limit.text} className="flex items-start gap-2 leading-snug text-ink-muted">
                <span className="mt-[7px] h-1 w-1 flex-none rounded-full bg-ink-faint" />
                <span className="min-w-0">
                  {limit.text}
                  {limit.tool && (
                    <button
                      type="button"
                      onClick={() => goTo(limit.tool!)}
                      className="ml-1.5 inline-flex items-center gap-0.5 whitespace-nowrap text-xs font-medium text-accent hover:underline"
                    >
                      Abrir {limit.where}
                      <ArrowRight size={11} />
                    </button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Modal>
  )
}

function Pill({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-bg px-2.5 py-1 text-ink-muted">
      {children}
    </span>
  )
}
