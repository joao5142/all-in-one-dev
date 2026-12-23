import type { CSSProperties } from 'react'
import { GROUP_LABEL, canHide, useMenu } from '@/app/menu-store'
import { TOOLS, type ToolDef, type ToolGroup } from '@/app/tools'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'

/** Escolher quais telas aparecem no menu da esquerda. */
export function MenuSettings() {
  const hidden = useMenu((s) => s.hidden)
  const { showAll } = useMenu.getState()
  const total = TOOLS.filter(canHide).length
  return (
    <div className="flex flex-col gap-5">
      <div className="flex min-h-8 items-center gap-4">
        <span role="status" className="flex-1">
          {hidden.length ? `${total - hidden.length} de ${total} no menu` : `Todas as ${total} telas no menu`}
        </span>
        <Button size="sm" disabled={hidden.length === 0} onClick={showAll}>
          Mostrar tudo
        </Button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-10 gap-y-5">
        <div className="flex flex-col gap-5">
          <Group group="daily" />
          <Group group="business" />
        </div>
        <Group group="tools" />
      </div>
      <p className="text-xs leading-relaxed text-ink-muted">
        Esconder só tira do menu: nada é apagado, e o Ctrl K e os atalhos continuam abrindo a tela. Com o Foco
        escondido, a contagem aparece no fim do menu, em &quot;escondidos&quot;. Início e Ajustes ficam
        sempre.
      </p>
    </div>
  )
}

function Group({ group }: { group: ToolGroup }) {
  return (
    <div>
      <h3 className="pb-1.5 text-xs font-semibold text-ink-faint">{GROUP_LABEL[group]}</h3>
      {TOOLS.filter((t) => t.group === group).map((t) => (
        <Row key={t.id} tool={t} />
      ))}
    </div>
  )
}

function Row({ tool }: { tool: ToolDef }) {
  const on = useMenu((s) => !s.hidden.includes(tool.id))
  const { hide, show } = useMenu.getState()
  const Icon = tool.icon
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={`${tool.label} no menu`}
      style={{ '--hue': `var(--hue-${tool.id})` } as CSSProperties}
      onClick={() => (on ? hide : show)(tool.id)}
      className="flex h-10 w-full items-center gap-2.5 border-b border-line text-left"
    >
      <Icon size={17} strokeWidth={1.8} className="text-hue/75" />
      <span className="flex-1">{tool.label}</span>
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
  )
}
