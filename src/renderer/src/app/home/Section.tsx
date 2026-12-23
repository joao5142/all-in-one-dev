import type { ReactNode } from 'react'

/** Bloco do Início: um título de verdade e o conteúdo solto na página. */
export function Section({
  title,
  note,
  end,
  children,
}: {
  title: string
  note?: string
  end?: ReactNode
  children: ReactNode
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <div className="flex items-baseline gap-2 pb-2">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note && <span className="min-w-0 truncate text-xs text-ink-muted">{note}</span>}
        <span className="flex-1" />
        {end}
      </div>
      {children}
    </section>
  )
}
