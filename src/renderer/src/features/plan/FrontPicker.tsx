import { Plus } from 'lucide-react'
import { useContextMenu } from '@/components/ui/context-menu'
import { cn } from '@/lib/cn'
import { frontStyle } from './front-tone'
import type { Front } from './plan-logic'
import { usePlan } from './plan-store'
import { editFront } from './plan-ui'

export const NO_FRONT = 'Sem categoria'

const Dot = ({ front }: { front?: Front }) => (
  <span aria-hidden="true" style={frontStyle(front)} className="h-3 w-3 rounded-full bg-[var(--front)]" />
)

/** A bolinha da cor (com o nome, se `label`): abre a escolha da categoria. */
export function FrontPicker({
  front,
  subject,
  label,
  className,
  onPick,
}: {
  front?: Front
  /** De quem é a categoria, para leitores de tela. */
  subject: string
  label?: boolean
  className?: string
  onPick: (id: string | undefined) => void
}) {
  const open = (from: Element) => {
    const r = from.getBoundingClientRect()
    const fronts = usePlan.getState().fronts.filter((f) => !f.archived)
    const hint = (on: boolean) => (on ? { hint: '✓' } : {})
    useContextMenu.getState().show(r.left - 6, r.bottom + 6, [
      ...fronts.map((f) => ({
        label: f.name,
        icon: <Dot front={f} />,
        ...hint(f.id === front?.id),
        onSelect: () => onPick(f.id),
      })),
      { label: NO_FRONT, icon: <Dot />, ...hint(!front), onSelect: () => onPick(undefined) },
      'separator',
      { label: 'Nova categoria…', icon: <Plus size={14} />, onSelect: () => editFront(null, onPick) },
    ])
  }
  return (
    <button
      type="button"
      style={frontStyle(front)}
      title={`${front?.name ?? NO_FRONT}. Clique para mudar`}
      aria-label={`Categoria de ${subject}: ${front?.name ?? NO_FRONT}`}
      aria-haspopup="menu"
      onClick={(e) => open(e.currentTarget)}
      className={cn('flex min-w-0 items-center gap-2 rounded-md text-left', className)}
    >
      <span
        aria-hidden="true"
        className="h-3 w-3 flex-none rounded-full bg-[var(--front)] ring-0 ring-[var(--front)]/25 transition-shadow hover:ring-4"
      />
      {label && <span className="hidden truncate @[560px]:inline">{front?.name ?? NO_FRONT}</span>}
    </button>
  )
}

/** A barra de tempo dividida pelas cores. `total`: o que a barra cheia representa, em minutos. */
export function TimeBar({
  slices,
  fronts,
  total,
  filter,
  className,
}: {
  slices: Array<{ front: string; minutes: number }>
  fronts: Front[]
  total: number
  filter: string | null
  className?: string
}) {
  const full = Math.max(total, slices.reduce((sum, s) => sum + s.minutes, 0), 1) // prettier-ignore
  return (
    <span
      aria-hidden="true"
      className={cn('flex gap-0.5 overflow-hidden rounded-full bg-surface-3', className)}
    >
      {slices.map((s) => (
        <span
          key={s.front}
          style={{
            ...frontStyle(fronts.find((f) => f.id === s.front)),
            width: `${(s.minutes / full) * 100}%`,
          }}
          className={cn(
            'flex-none bg-[var(--front)] transition-[width,opacity] duration-200 motion-reduce:transition-none',
            filter !== null && filter !== s.front && 'opacity-25',
          )}
        />
      ))}
    </span>
  )
}
