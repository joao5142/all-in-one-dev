import { useEffect, useState } from 'react'
import { ChevronDown, EyeOff, SlidersHorizontal } from 'lucide-react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { formatClock, relativeTime } from '@/lib/time'
import { cn } from '@/lib/cn'
import { toast } from '@/lib/toast'
import { openContextMenu } from '@/components/ui/context-menu'
import { useLibrary } from '@/platform/library/library-store'
import { AppLogo } from '@/platform/appearance/AppLogo'
import { useRemaining, useTimer } from '@/features/focus'
import { GROUP_LABEL, canHide, useMenu } from './menu-store'
import { useNav } from './nav-store'
import { openSettings } from './settings-nav'
import { toolHueStyle } from './tool-hues'
import { TOOLS, type ToolDef, type ToolGroup } from './tools'

/**
 * Menu principal. Nível 1 da hierarquia: "onde estou". Agrupado por uso,
 * com o nome ao lado do ícone e um destaque só para a tela atual.
 */
export function Rail() {
  const groups: ToolGroup[] = ['start', 'daily', 'business', 'tools']
  const hidden = useMenu((s) => s.hidden)
  // Com o tempo rodando, o Foco volta para o contador não sumir.
  const focusBusy = useTimer((s) => s.status !== 'idle')
  const visible = (t: ToolDef) => !hidden.includes(t.id) || (t.id === 'focus' && focusBusy)
  const sections = groups
    .map((group) => ({ group, tools: TOOLS.filter((t) => t.group === group && visible(t)) }))
    .filter((s) => s.tools.length > 0)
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
      {/* Numa janela baixa, só a lista rola: Ajustes e o backup continuam à vista. */}
      <div className="-mx-2.5 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5">
        {sections.map(({ group, tools }) => (
          <div key={group} className="flex flex-none flex-col gap-0.5">
            {GROUP_LABEL[group] && (
              <div className="px-3 pb-1.5 pt-3.5 text-xs font-semibold text-ink-faint">
                {GROUP_LABEL[group]}
              </div>
            )}
            {tools.map((t) => (
              <NavItem key={t.id} tool={t} />
            ))}
          </div>
        ))}
        {hidden.length > 0 && <HiddenTools />}
      </div>
      {TOOLS.filter((t) => t.group === 'footer').map((t) => (
        <NavItem key={t.id} tool={t} />
      ))}
      <BackupLine />
    </ResizablePane>
  )
}

/** O que saiu do menu, recolhido: dá para lembrar que existe e trazer de volta com um clique. */
function HiddenTools() {
  const hidden = useMenu((s) => s.hidden)
  const [open, setOpen] = useState(false)
  const { show } = useMenu.getState()
  return (
    <div className="flex flex-none flex-col gap-0.5 pt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-9 items-center gap-2.5 rounded-lg px-3 text-left text-[13px] text-ink-faint hover:bg-surface-2/60 hover:text-ink-muted"
      >
        <EyeOff size={17} strokeWidth={1.8} />
        <span className="flex-1">
          {hidden.length} {hidden.length === 1 ? 'escondido' : 'escondidos'}
        </span>
        <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />
      </button>
      {open &&
        TOOLS.filter((t) => hidden.includes(t.id)).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={`Mostrar ${t.label} no menu`}
            style={toolHueStyle(t.id)}
            onClick={() => show(t.id)}
            className="flex h-9 items-center gap-2.5 rounded-lg px-3 text-left text-[13px] text-ink-muted hover:bg-surface-2/60 hover:text-ink"
          >
            <t.icon size={17} strokeWidth={1.8} className="text-hue/75" />
            <span className="flex-1">{t.label}</span>
            <span className="text-xs text-ink-faint">Mostrar</span>
          </button>
        ))}
    </div>
  )
}

function NavItem({ tool }: { tool: ToolDef }) {
  const active = useNav((s) => s.tool === tool.id)
  const go = useNav((s) => s.go)
  const Icon = tool.icon
  // Só as ferramentas têm cor; Início e Ajustes ficam no tom do tema.
  const colored = canHide(tool)
  const hide = () => {
    useMenu.getState().hide(tool.id)
    toast.action(`${tool.label} saiu do menu`, 'Desfazer', () => useMenu.getState().show(tool.id))
  }
  return (
    <button
      type="button"
      data-tool={tool.id}
      style={toolHueStyle(tool.id)}
      onClick={() => go(tool.id)}
      onContextMenu={
        colored
          ? (e) =>
              openContextMenu(e, [
                { label: `Esconder ${tool.label}`, icon: <EyeOff size={14} />, onSelect: hide },
                {
                  label: 'Escolher o que aparece...',
                  icon: <SlidersHorizontal size={14} />,
                  onSelect: () => openSettings('menu'),
                },
              ])
          : undefined
      }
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
