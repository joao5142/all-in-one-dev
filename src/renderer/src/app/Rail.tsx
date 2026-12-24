import { createContext, useContext, useEffect, useState } from 'react'
import { ChevronDown, CornerDownRight, EyeOff, SlidersHorizontal } from 'lucide-react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { formatClock, relativeTime } from '@/lib/time'
import { cn } from '@/lib/cn'
import { useMedia } from '@/lib/useMedia'
import { toast } from '@/lib/toast'
import { openContextMenu } from '@/components/ui/context-menu'
import { useLibrary } from '@/platform/library/library-store'
import { AppLogo } from '@/platform/appearance/AppLogo'
import { useRemaining, useTimer } from '@/features/focus'
import { MenuDropLine } from './MenuDropLine'
import { dragSource, groupDrop, moveToolTo, toolDrop, useMenuDrag } from './menu-drag'
import { canHide, useMenu, type MenuGroup } from './menu-store'
import { useNav } from './nav-store'
import { openSettings } from './settings-nav'
import { toolHueStyle } from './tool-hues'
import { TOOLS, toolById, type ToolDef, type ToolId } from './tools'

/** Janela estreita: o menu fica só com os ícones, e o nome aparece ao passar o mouse. */
const Compact = createContext(false)

/**
 * Menu principal. Nível 1 da hierarquia: "onde estou". Agrupado como a pessoa quiser,
 * com o nome ao lado do ícone e um destaque só para a tela atual.
 */
export function Rail() {
  const hidden = useMenu((s) => s.hidden)
  const groups = useMenu((s) => s.groups)
  const compact = useMedia('(max-width: 1119px)')
  const content = (
    <Compact.Provider value={compact}>
      {!compact && <AppLogo />}
      {/* Numa janela baixa, só a lista rola: Ajustes e o backup continuam à vista. */}
      <div
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto',
          compact ? '-mx-2 px-2' : '-mx-2.5 px-2.5',
        )}
      >
        {TOOLS.filter((x: ToolDef) => x.group === 'start').map((x) => (
          <NavItem key={x.id} tool={x} />
        ))}
        {groups.map((g) => (
          <Group key={g.id} group={g} tools={g.tools.filter((id) => !hidden.includes(id))} />
        ))}
        {hidden.length > 0 && <HiddenTools />}
      </div>
      {TOOLS.filter((t) => t.group === 'footer').map((t) => (
        <NavItem key={t.id} tool={t} />
      ))}
      <BackupLine />
    </Compact.Provider>
  )
  if (compact)
    return (
      <nav aria-label="Navegação" className={cn(PANE, 'w-14 flex-none px-2')}>
        {content}
      </nav>
    )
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
      rest={600}
      className={cn(PANE, 'px-2.5')}
    >
      {content}
    </ResizablePane>
  )
}

const PANE = 'flex flex-col gap-0.5 border-r border-line bg-surface-1 py-3.5'

/** Um grupo: o título recolhe e abre. Recolhido, ele mesmo diz qual das telas dele está aberta. */
function Group({ group, tools }: { group: MenuGroup; tools: ToolId[] }) {
  const closed = useMenu((s) => s.collapsed.includes(group.id))
  const current = useNav((s) => tools.find((id) => id === s.tool))
  const compact = useContext(Compact)
  const target = useMenuDrag((s) => !!s.over && 'group' in s.over && s.over.group === group.id)
  if (!tools.length) return null
  return (
    <div className="flex flex-none flex-col gap-0.5" role="group" aria-label={group.name}>
      <button
        type="button"
        aria-expanded={!closed}
        title={`${closed ? 'Abrir' : 'Recolher'} ${group.name}`}
        onClick={() => useMenu.getState().toggleGroup(group.id)}
        {...dragSource({ group: group.id })}
        {...groupDrop(group, closed ? undefined : tools[0])}
        className={cn(
          'group relative flex flex-none items-center gap-1.5 rounded-lg text-left hover:bg-surface-2/60 hover:text-ink',
          closed ? 'text-[13px] text-ink-muted' : 'text-xs font-semibold text-ink-faint',
          compact ? (closed ? 'h-8 justify-center' : 'h-4 px-1.5') : 'mt-2 h-8 px-3',
          target && 'outline-2 -outline-offset-2 outline-accent',
        )}
      >
        <MenuDropLine group={group.id} />
        {compact && !closed && <span aria-hidden="true" className="h-px w-full bg-line" />}
        <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate'}>
          {group.name}
          {closed && current && (
            <>
              <span className="px-1.5 text-ink-faint">/</span>
              <span className="font-semibold text-ink">{toolById(current).label}</span>
            </>
          )}
        </span>
        {closed && !compact && tools.includes('focus') && <TimerBadge />}
        <ChevronDown
          size={14}
          className={cn(
            'flex-none text-ink-faint transition-transform',
            compact && !closed && 'hidden',
            closed ? '-rotate-90' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100',
          )}
        />
      </button>
      {!closed && tools.map((id) => <NavItem key={id} tool={toolById(id)} group={group.id} />)}
    </div>
  )
}

/** O que saiu do menu, recolhido: dá para lembrar que existe e trazer de volta com um clique. */
function HiddenTools() {
  const hidden = useMenu((s) => s.hidden)
  const compact = useContext(Compact)
  const [open, setOpen] = useState(false)
  const { show } = useMenu.getState()
  return (
    <div className="flex flex-none flex-col gap-0.5 pt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={compact ? `${hidden.length} fora do menu` : undefined}
        className={cn(
          'flex h-9 items-center gap-2.5 rounded-lg text-left text-[13px] text-ink-faint hover:bg-surface-2/60 hover:text-ink-muted',
          compact ? 'justify-center' : 'px-3',
        )}
      >
        <EyeOff size={17} strokeWidth={1.8} />
        <span className={compact ? 'sr-only' : 'flex-1'}>
          {hidden.length} {hidden.length === 1 ? 'escondido' : 'escondidos'}
        </span>
        {/* Com o Foco escondido, a contagem continua à vista aqui. */}
        {hidden.includes('focus') && !compact && <TimerBadge />}
        {!compact && <ChevronDown size={14} className={cn('transition-transform', open && 'rotate-180')} />}
      </button>
      {open &&
        TOOLS.filter((t) => hidden.includes(t.id)).map((t) => (
          <button
            key={t.id}
            type="button"
            aria-label={`Mostrar ${t.label} no menu`}
            style={toolHueStyle(t.id)}
            onClick={() => show(t.id)}
            title={compact ? `Mostrar ${t.label}` : undefined}
            className={cn(
              'flex h-9 items-center gap-2.5 rounded-lg text-left text-[13px] text-ink-muted hover:bg-surface-2/60 hover:text-ink',
              compact ? 'justify-center opacity-60' : 'px-3',
            )}
          >
            <t.icon size={17} strokeWidth={1.8} className="text-hue/75" />
            {!compact && (
              <>
                <span className="flex-1">{t.label}</span>
                <span className="text-xs text-ink-faint">Mostrar</span>
              </>
            )}
          </button>
        ))}
    </div>
  )
}

function NavItem({ tool, group }: { tool: ToolDef; group?: string }) {
  const active = useNav((s) => s.tool === tool.id)
  const go = useNav((s) => s.go)
  const compact = useContext(Compact)
  const dragging = useMenuDrag((s) => !!s.dragged && 'tool' in s.dragged && s.dragged.tool === tool.id)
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
      {...(group ? { ...dragSource({ tool: tool.id }), ...toolDrop(tool.id) } : {})}
      onContextMenu={
        colored
          ? (e) =>
              openContextMenu(e, [
                ...useMenu
                  .getState()
                  .groups.filter((g) => g.id !== group)
                  .map((g) => ({
                    label: `Mover para ${g.name}`,
                    icon: <CornerDownRight size={14} />,
                    onSelect: () => moveToolTo(tool.id, { group: g.id }),
                  })),
                'separator',
                { label: `Esconder ${tool.label}`, icon: <EyeOff size={14} />, onSelect: hide },
                {
                  label: 'Organizar o menu...',
                  icon: <SlidersHorizontal size={14} />,
                  onSelect: () => openSettings('menu'),
                },
              ])
          : undefined
      }
      title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative flex items-center rounded-lg text-left text-[13px] transition-colors',
        compact ? 'min-h-9 flex-col justify-center py-1.5' : 'h-9 gap-2.5 px-3',
        active
          ? cn('font-semibold text-ink', colored ? 'bg-hue/10' : 'bg-surface-2')
          : 'text-ink-muted hover:bg-surface-2/60 hover:text-ink',
        dragging && 'opacity-40',
      )}
    >
      {group && <MenuDropLine tool={tool.id} />}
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
      <span className={compact ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{tool.label}</span>
      {tool.id === 'focus' && <TimerBadge />}
    </button>
  )
}

/** O tempo do foco aparece no menu enquanto roda (antes ficava na barra do topo). */
function TimerBadge() {
  const compact = useContext(Compact)
  const status = useTimer((s) => s.status)
  const remaining = useRemaining()
  if (status === 'idle') return null
  return (
    <span
      className={cn(
        'font-mono',
        compact ? 'text-[10px] leading-tight' : 'text-xs',
        status === 'running' ? 'text-hue' : 'text-ink-faint',
      )}
    >
      {formatClock(remaining)}
    </span>
  )
}

function BackupLine() {
  const compact = useContext(Compact)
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
      title={[compact && text, backup.lastError ?? backup.dir ?? 'Escolher pasta de backup']
        .filter(Boolean)
        .join(': ')}
      className={cn(
        'flex items-center gap-2 pb-0.5 pt-2 text-left text-xs text-ink-faint hover:text-ink-muted',
        compact ? 'justify-center' : 'px-3',
      )}
    >
      <span className={cn('h-1.5 w-1.5 flex-none rounded-full', tone)} />
      <span className={compact ? 'sr-only' : undefined}>{text}</span>
    </button>
  )
}
