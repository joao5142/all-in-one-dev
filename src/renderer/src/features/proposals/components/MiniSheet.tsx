import type { CSSProperties } from 'react'
import { proposalTotals, type Proposal } from '@shared/proposals'
import { short } from '../proposals-ui'
import { brandParts, useBranding } from '../useBranding'

const SHOWN = 3

/** A folha em miniatura, sempre em papel claro. Clicar abre a proposta. */
export function MiniSheet({ proposal: p, onOpen }: { proposal: Proposal; onOpen: () => void }) {
  const { color, start, end } = brandParts(useBranding())
  const { total, stepAmounts } = proposalTotals(p)
  const steps = p.steps.map((s, i) => ({ ...s, value: stepAmounts[i] })).filter((s) => s.title.trim())
  const rest = steps.length - SHOWN
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Abrir ${p.title || `a proposta ${p.number}`}`}
      style={{ '--brand': color } as CSSProperties}
      className="w-[272px] max-w-full -rotate-2 rounded-[4px] bg-white px-[17px] py-[15px] text-left text-[#16181d] shadow-lg transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none"
    >
      <span className="flex items-end gap-3 border-b-2 border-[var(--brand)] pb-2">
        <span className="min-w-0 truncate font-mono text-[13px] font-bold leading-tight">
          {start}
          <span className="text-[var(--brand)]">{end}</span>
        </span>
        <span className="flex-none text-[11px] leading-tight text-[#5b6170]">nº {p.number}</span>
      </span>
      <span className="line-clamp-2 pt-3 text-[15px] font-bold leading-snug">{p.title || 'Sem título'}</span>
      <span className="flex flex-col gap-1 pt-3 text-[11px] leading-tight text-[#5b6170]">
        {steps.slice(0, SHOWN).map((s) => (
          <span key={s.id} className="flex gap-2">
            <span className="min-w-0 flex-1 truncate">{s.title}</span>
            {!!s.value && <span className="tabular-nums">{short(s.value)}</span>}
          </span>
        ))}
        {rest > 0 && <span>{rest === 1 ? 'Mais 1 etapa' : `Mais ${rest} etapas`}</span>}
      </span>
      <span className="flex items-center gap-2 pt-2.5">
        <span className="min-w-0 flex-1 truncate text-xs">{p.client}</span>
        <span className="rounded-md bg-[var(--brand)] px-2.5 py-1 text-sm font-bold tabular-nums text-white">
          {short(total)}
        </span>
      </span>
    </button>
  )
}
