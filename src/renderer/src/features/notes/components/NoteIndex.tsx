import { cn } from '@/lib/cn'
import type { Section } from '@/lib/note-text'

/** "Nesta nota": os títulos, com o trecho do cursor marcado. Só com espaço e mais de um título. */
export function NoteIndex({
  sections,
  line,
  onGo,
}: {
  sections: Section[]
  line: number
  onGo: (line: number) => void
}) {
  if (sections.length < 2) return null
  const top = Math.min(...sections.map((s) => s.level))
  const now = sections.findLast((s) => s.line <= line) ?? sections[0]
  return (
    <nav
      aria-label="Nesta nota"
      className="hidden w-[210px] flex-none flex-col gap-0.5 overflow-y-auto px-4 pb-6 pt-7 text-[13px] min-[1340px]:flex"
    >
      <h2 className="mb-1.5 px-2.5 text-xs font-semibold text-ink-faint">Nesta nota</h2>
      {sections.map((s) => (
        <button
          key={s.line}
          type="button"
          aria-current={s === now ? 'true' : undefined}
          onClick={() => onGo(s.line)}
          title={s.text}
          style={{ paddingLeft: 10 + (s.level - top) * 10 }}
          className={cn(
            'relative flex-none truncate rounded-md py-1.5 pr-2 text-left hover:bg-surface-2/60',
            s === now ? 'font-semibold text-ink' : 'text-ink-muted hover:text-ink',
          )}
        >
          {s === now && <span className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-hue" />}
          {s.text}
        </button>
      ))}
    </nav>
  )
}
