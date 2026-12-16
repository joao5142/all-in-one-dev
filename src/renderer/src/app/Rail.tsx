import { useEffect } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { formatClock, relativeTime } from '@/lib/time'
import { cn } from '@/lib/cn'
import { useLibrary } from '@/platform/library/library-store'
import { AppLogo } from '@/platform/appearance/AppLogo'
import { useRemaining, useTimer } from '@/features/focus'
import { useNav } from './nav-store'
import { toolHueStyle } from './tool-hues'
import { TOOLS, type ToolDef, type ToolGroup } from './tools'

const GROUP_LABEL: Partial<Record<ToolGroup, string>> = {
  daily: 'Dia a dia',
  business: 'Empresa',
  tools: 'Ferramentas',
}

/**
 * Menu principal. Nível 1 da hierarquia: "onde estou". Agrupado por uso,
 * com o nome ao lado do ícone e um destaque só para a tela atual.
 */
export function Rail() {
  const groups: ToolGroup[] = ['start', 'daily', 'business', 'tools']
  return (
    <ResizablePane
      as="nav"
      aria-label="Navegação"
      id="rail"
      side="left"
      label="menu"
      defaultSize={216}
      min={168}
      max={320}
      className="flex flex-col gap-0.5 border-r border-line bg-surface-1 px-2.5 py-3.5"
    >
      <AppLogo />
      {groups.map((group) => (
        <div key={group} className="flex flex-col gap-0.5">
          {GROUP_LABEL[group] && (
            <div className="px-3 pb-1.5 pt-3.5 text-xs font-semibold text-ink-faint">
              {GROUP_LABEL[group]}
            </div>
          )}
          {TOOLS.filter((t) => t.group === group).map((t) => (
            <NavItem key={t.id} tool={t} />
          ))}
        </div>
      ))}
      <span className="flex-1" />
      {TOOLS.filter((t) => t.group === 'footer').map((t) => (
        <NavItem key={t.id} tool={t} />
      ))}
      <BackupLine />
    </ResizablePane>
  )
}

function NavItem({ tool }: { tool: ToolDef }) {
  const active = useNav((s) => s.tool === tool.id)
  const go = useNav((s) => s.go)
  const Icon = tool.icon
  // Só as ferramentas têm cor; Início e Ajustes ficam no tom do tema.
  const colored = tool.group === 'daily' || tool.group === 'business' || tool.group === 'tools'
  return (
    <button
      type="button"
      data-tool={tool.id}
      style={toolHueStyle(tool.id)}
      onClick={() => go(tool.id)}
      title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex h-9 items-center gap-2.5 rounded-lg px-3 text-left text-[13px] transition-colors',
        active
          ? cn('font-semibold text-ink', colored ? 'bg-hue/10' : 'bg-surface-2')
          : 'text-ink-muted hover:bg-surface-2/60 hover:text-ink',
      )}
    >
      {active && (
        <span
          className={cn(
            'absolute bottom-2 left-0 top-2 w-[3px] rounded-full',
            colored ? 'bg-hue' : 'bg-accent',
          )}
        />
      )}
      <Icon
        size={17}
        strokeWidth={1.8}
        className={colored ? (active ? 'text-hue' : 'text-hue/75') : active ? 'text-accent' : undefined}
      />
      <span className="flex-1">{tool.label}</span>
      {tool.id === 'focus' && <TimerBadge />}
    </button>
  )
}

/** O tempo do foco aparece no menu enquanto roda (antes ficava na barra do topo). */
function TimerBadge() {
  const status = useTimer((s) => s.status)
  const remaining = useRemaining()
  if (status === 'idle') return null
  return (
    <span className={cn('font-mono text-xs', status === 'running' ? 'text-hue' : 'text-ink-faint')}>
      {formatClock(remaining)}
    </span>
  )
}

function BackupLine() {
  const backup = useLibrary((s) => s.info?.backup)
  const go = useNav((s) => s.go)
  // O backup roda sozinho a cada 10 min: relê o estado de tempos em tempos.
  useEffect(() => {
    const t = setInterval(() => void useLibrary.getState().loadInfo(), 60_000)
    return () => clearInterval(t)
  }, [])
  if (!backup) return null
  const tone = !backup.dir ? 'bg-ink-faint' : backup.lastError ? 'bg-danger' : 'bg-ok'
  const text = !backup.dir
    ? 'Backup desligado'
    : backup.lastError
      ? 'Backup falhou'
      : backup.lastAt
        ? `Backup ${relativeTime(backup.lastAt)}`
        : 'Backup ligado'
  return (
    <button
      type="button"
      onClick={() => go('settings')}
      title={backup.lastError ?? backup.dir ?? 'Escolher pasta de backup'}
      className="flex items-center gap-2 px-3 pb-0.5 pt-2 text-left text-xs text-ink-faint hover:text-ink-muted"
    >
      <span className={cn('h-1.5 w-1.5 flex-none rounded-full', tone)} />
      {text}
    </button>
  )
}
