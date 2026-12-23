import { useEffect, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { GripVertical, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { MenuDropLine } from '@/app/MenuDropLine'
import { dragSource, groupDrop, toolDrop, useMenuDrag } from '@/app/menu-drag'
import {
  MENU_TOOLS,
  NAME_MAX,
  arrange,
  defaultGroups,
  heirOf,
  isDefaultMenu,
  moveGroup,
  newGroup,
  removeGroup,
  stepTool,
  useMenu,
  type MenuGroup,
} from '@/app/menu-store'
import { toolById, type ToolId } from '@/app/tools'
import { Button, IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

/** As setas movem; o foco acompanha o item, que pode ter mudado de grupo. */
const keepFocus = (id: string): void => {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-menu-handle="${id}"]`)?.focus())
}
const arrow = (e: KeyboardEvent): -1 | 1 | null =>
  e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : null

/** A ordem, os grupos e o que aparece no menu da esquerda. */
export function MenuSettings() {
  const hidden = useMenu((s) => s.hidden)
  const groups = useMenu((s) => s.groups)
  const [said, setSaid] = useState('')
  const total = MENU_TOOLS.length

  const add = () => {
    const group = newGroup('Novo grupo')
    arrange([...groups, group], 'Grupo criado no fim da lista')
    requestAnimationFrame(() => {
      const input = document.querySelector<HTMLInputElement>(`[data-menu-name="${group.id}"]`)
      input?.focus()
      input?.select()
    })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        <span role="status" className="flex-1 whitespace-nowrap">
          {hidden.length ? `${total - hidden.length} de ${total} no menu` : `Todas as ${total} telas no menu`}
        </span>
        {!isDefaultMenu(groups) && (
          <Button
            size="sm"
            variant="ghost"
            icon={<RotateCcw size={13} />}
            onClick={() => arrange(defaultGroups(), 'Menu de volta à ordem padrão')}
          >
            Ordem padrão
          </Button>
        )}
        {hidden.length > 0 && (
          <Button size="sm" onClick={useMenu.getState().showAll}>
            Mostrar tudo
          </Button>
        )}
        <Button size="sm" icon={<Plus size={13} />} onClick={add}>
          Novo grupo
        </Button>
      </div>
      <div className="flex max-w-[560px] flex-col gap-4">
        {groups.map((g) => (
          <Group key={g.id} group={g} groups={groups} onSay={setSaid} />
        ))}
      </div>
      <span role="status" className="sr-only">
        {said}
      </span>
      <p className="text-xs leading-relaxed text-ink-muted">
        Arraste pela alça, ou use as setas do teclado com ela em foco. Também dá para arrastar direto na
        lateral. Os atalhos não mudam quando a tela muda de lugar, e o Ctrl K continua abrindo as escondidas.
        Com o Foco escondido, a contagem aparece no fim do menu. Início e Ajustes ficam sempre.
      </p>
    </div>
  )
}

const HANDLE =
  'flex h-7 w-6 flex-none cursor-grab items-center justify-center rounded text-ink-faint hover:text-ink active:cursor-grabbing'

function Group({
  group,
  groups,
  onSay,
}: {
  group: MenuGroup
  groups: MenuGroup[]
  onSay: (text: string) => void
}) {
  const [name, setName] = useState(group.name)
  // Desfazer e "Ordem padrão" também mudam o nome.
  useEffect(() => setName(group.name), [group.name])
  const target = useMenuDrag((s) => !!s.over && 'group' in s.over && s.over.group === group.id)
  const heir = heirOf(groups, group.id)
  const saveName = () => {
    useMenu.getState().renameGroup(group.id, name)
    setName(useMenu.getState().groups.find((g) => g.id === group.id)?.name ?? name)
  }
  const remove = () => {
    if (!heir) return
    arrange(
      removeGroup(groups, group.id),
      group.tools.length
        ? `${group.name} apagado. As telas foram para ${heir.name}`
        : `${group.name} apagado`,
    )
  }
  return (
    <section aria-label={group.name}>
      <div {...groupDrop(group, group.tools[0])} className="relative flex h-9 items-center gap-1.5">
        <MenuDropLine group={group.id} />
        <button
          type="button"
          data-menu-handle={group.id}
          aria-label={`Mover o grupo ${group.name}: setas para cima e para baixo`}
          {...dragSource({ group: group.id })}
          onKeyDown={(e) => {
            const delta = arrow(e)
            if (!delta) return
            e.preventDefault()
            const other = groups[groups.indexOf(group) + delta]
            if (!other) return
            useMenu.getState().setGroups(moveGroup(groups, group.id, other.id))
            onSay(`${group.name}, grupo ${groups.indexOf(other) + 1} de ${groups.length}`)
            keepFocus(group.id)
          }}
          className={HANDLE}
        >
          <GripVertical size={15} />
        </button>
        <input
          data-menu-name={group.id}
          value={name}
          maxLength={NAME_MAX}
          aria-label="Nome do grupo"
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="h-7 w-56 min-w-0 rounded-md border border-transparent bg-transparent px-1.5 font-semibold outline-hidden hover:border-line focus:border-ink-faint focus:bg-surface-1"
        />
        <span className="flex-1" />
        {heir && (
          <IconButton label={`Apagar o grupo ${group.name}`} onClick={remove}>
            <Trash2 size={14} />
          </IconButton>
        )}
      </div>
      {group.tools.map((id) => (
        <Row key={id} id={id} groups={groups} onSay={onSay} />
      ))}
      {group.tools.length === 0 && (
        <div
          {...groupDrop(group)}
          className={cn(
            'flex h-11 items-center justify-center rounded-lg border border-dashed text-ink-muted',
            target ? 'border-accent' : 'border-line',
          )}
        >
          Arraste telas para cá
        </div>
      )}
    </section>
  )
}

function Row({ id, groups, onSay }: { id: ToolId; groups: MenuGroup[]; onSay: (text: string) => void }) {
  const on = useMenu((s) => !s.hidden.includes(id))
  const dragging = useMenuDrag((s) => !!s.dragged && 'tool' in s.dragged && s.dragged.tool === id)
  const { hide, show } = useMenu.getState()
  const tool = toolById(id)
  const Icon = tool.icon
  return (
    <div
      {...toolDrop(id)}
      style={{ '--hue': `var(--hue-${id})` } as CSSProperties}
      className={cn('relative flex h-10 items-center gap-1.5 border-t border-line', dragging && 'opacity-40')}
    >
      <MenuDropLine tool={id} />
      <button
        type="button"
        data-menu-handle={id}
        aria-label={`Mover ${tool.label}: setas para cima e para baixo`}
        {...dragSource({ tool: id })}
        onKeyDown={(e) => {
          const delta = arrow(e)
          if (!delta) return
          e.preventDefault()
          const next = stepTool(groups, id, delta)
          if (next === groups) return
          useMenu.getState().setGroups(next)
          const home = next.find((g) => g.tools.includes(id))!
          onSay(`${tool.label}, ${home.tools.indexOf(id) + 1} de ${home.tools.length} em ${home.name}`)
          keepFocus(id)
        }}
        className={HANDLE}
      >
        <GripVertical size={15} />
      </button>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${tool.label} no menu`}
        onClick={() => (on ? hide : show)(id)}
        className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-left"
      >
        <Icon size={17} strokeWidth={1.8} className="flex-none text-hue/75" />
        <span className={cn('min-w-0 flex-1 truncate', !on && 'text-ink-muted')}>{tool.label}</span>
        <span
          className={cn(
            'flex h-5 w-9 flex-none rounded-full p-0.5 transition-colors',
            on ? 'bg-accent' : 'bg-ink-faint/60',
          )}
        >
          <span
            className={cn(
              'h-4 w-4 rounded-full transition-transform',
              on ? 'translate-x-4 bg-on-accent' : 'bg-surface-1',
            )}
          />
        </span>
      </button>
    </div>
  )
}
