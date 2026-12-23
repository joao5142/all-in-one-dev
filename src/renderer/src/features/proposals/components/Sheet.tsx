import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type TextareaHTMLAttributes } from 'react' // prettier-ignore
import { ArrowDown, ArrowUp, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import { DEFAULT_BRANDING, formatMoney, type HoursBranding } from '@shared/hours'
import { linesOf, proposalTotals, type Proposal } from '@shared/proposals'
import { IconButton } from '@/components/ui/Button'
import { useContextMenu } from '@/components/ui/context-menu'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { MoneyInput, NumberInput } from '../fields'
import { useProposals } from '../proposals-store'
import { dateBr } from '../proposals-ui'

const EDIT =
  'rounded-[5px] outline-hidden placeholder:text-[#6b7280] enabled:hover:bg-[#4338ca0d] focus:bg-white focus:outline-2 focus:outline-solid focus:outline-[var(--brand)]'
const LABEL = 'pb-1 font-bold text-[#5b6170]'
const HEADING = 'pb-1.5 text-[15px] font-bold'
const oneLine = (text: string): string => text.replace(/\n/g, ' ')
const comma = (n: number): string => String(n).replace('.', ',')

/** Marca e dados de quem presta o serviço: os mesmos do relatório das Horas. */
function useBranding(): HoursBranding {
  const [branding, setBranding] = useState<HoursBranding>(DEFAULT_BRANDING)
  useEffect(() => {
    const load = () =>
      void api.hours
        .config()
        .then((c) => setBranding(c.branding))
        .catch(() => undefined)
    load()
    return api.hours.onChanged(load)
  }, [])
  return branding
}

/**
 * A proposta como o cliente recebe (o desenho é o de `main/services/proposals-pdf.ts`), com cada
 * texto editável no lugar. O que não é texto da folha (cobrança, prazo, datas) fica no painel ao lado.
 */
export function Sheet({ proposal: p }: { proposal: Proposal }) {
  const { patch, patchStep, addStep, removeStep, moveStep } = useProposals.getState()
  const branding = useBranding()
  const totals = proposalTotals(p)
  const set = <K extends keyof Proposal>(key: K, value: Proposal[K]) => patch(p.id, { [key]: value })
  const locked = p.status === 'approved'
  const brandColor = /^#[0-9a-f]{6}$/i.test(branding.accent) ? branding.accent : '#4338ca'
  const dot = branding.brand.lastIndexOf('.')
  const showValues = p.billing !== 'fixed'
  const columns = showValues
    ? 'grid-cols-[26px_minmax(0,1fr)_72px_124px]'
    : 'grid-cols-[26px_minmax(0,1fr)_72px]'

  const stepMenu = (from: Element, id: string, i: number) => {
    const r = from.getBoundingClientRect()
    useContextMenu.getState().show(r.right - 200, r.bottom + 4, [
      {
        label: 'Subir etapa',
        icon: <ArrowUp size={14} />,
        disabled: i === 0,
        onSelect: () => moveStep(p.id, id, -1),
      },
      {
        label: 'Descer etapa',
        icon: <ArrowDown size={14} />,
        disabled: i === p.steps.length - 1,
        onSelect: () => moveStep(p.id, id, 1),
      },
      'separator',
      {
        label: 'Remover etapa',
        icon: <Trash2 size={14} />,
        danger: true,
        onSelect: () => removeStep(p.id, id),
      },
    ])
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto bg-surface-2 px-6 pb-16 pt-7">
      <fieldset
        disabled={locked}
        data-theme="papel"
        aria-label="Folha da proposta"
        style={{ '--brand': brandColor } as CSSProperties}
        className="mx-auto flex max-w-[780px] flex-col gap-6 rounded-sm bg-white px-[52px] py-12 text-[13px] leading-relaxed text-[#16181d] shadow-lg"
      >
        <div className="flex items-end gap-6 border-b-[3px] border-[var(--brand)] pb-3.5">
          <div className="flex-none whitespace-nowrap font-mono text-[28px] font-bold leading-tight tracking-tight">
            {dot > 0 ? branding.brand.slice(0, dot) : branding.brand}
            <span className="text-[var(--brand)]">{dot > 0 && branding.brand.slice(dot)}</span>
          </div>
          <div className="min-w-0 flex-1 text-right">
            <div className="text-xs text-[#5b6170]">Proposta comercial nº {p.number}</div>
            <Text
              aria-label="Título"
              value={p.title}
              onChange={(e) => set('title', oneLine(e.target.value))}
              placeholder="Ex.: Portal do cooperado"
              autoFocus={!p.title}
              className="text-right text-[21px] font-bold leading-tight"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-6">
          <div title="Vem da identidade do relatório das Horas, em Ajustes">
            <div className={LABEL}>Prestador</div>
            {[branding.brand, branding.name, branding.document && `CNPJ/CPF ${branding.document}`]
              .filter(Boolean)
              .map((line) => (
                <div key={line} className="[overflow-wrap:anywhere]">
                  {line}
                </div>
              ))}
          </div>
          <div>
            <div className={LABEL}>Cliente</div>
            <Text
              aria-label="Cliente"
              value={p.client}
              onChange={(e) => set('client', oneLine(e.target.value))}
              placeholder="Nome do cliente"
            />
            <Text
              aria-label="A quem vai"
              value={p.contact}
              onChange={(e) => set('contact', oneLine(e.target.value))}
              placeholder="A/C: nome ou e-mail"
            />
          </div>
          <div>
            <div className={LABEL}>Datas</div>
            <div>Emitida em {dateBr(p.issuedAt)}</div>
            {p.validUntil && <div>Válida até {dateBr(p.validUntil)}</div>}
          </div>
        </div>

        <section>
          <h3 className={HEADING}>Contexto</h3>
          <Text
            aria-label="Contexto"
            value={p.context}
            onChange={(e) => set('context', e.target.value)}
            placeholder="Por que este trabalho? Em branco, não aparece no PDF."
          />
        </section>

        <section>
          <h3 className={HEADING}>Escopo{showValues && ' e investimento'}</h3>
          <div className={cn('grid gap-x-3 border-b-2 border-[#16181d] py-1.5 text-xs font-bold', columns)}>
            <span>#</span>
            <span>Etapa</span>
            <span className="text-right">Horas</span>
            {showValues && <span className="text-right">Valor</span>}
          </div>
          <ol>
            {p.steps.map((s, i) => (
              <li
                key={s.id}
                className={cn('group relative grid gap-x-3 border-b border-[#d5d8df] py-2.5', columns)}
              >
                <span className="font-mono">{i + 1}</span>
                <div className="min-w-0">
                  <Text
                    aria-label={`Título da etapa ${i + 1}`}
                    value={s.title}
                    onChange={(e) => patchStep(p.id, s.id, { title: oneLine(e.target.value) })}
                    placeholder="Ex.: API de guias e regras"
                    className="font-semibold"
                  />
                  <Text
                    aria-label={`Descrição da etapa ${i + 1}`}
                    value={s.description}
                    onChange={(e) => patchStep(p.id, s.id, { description: e.target.value })}
                    placeholder="Detalhe (opcional)"
                    className="text-[#5b6170]"
                  />
                </div>
                <NumberInput
                  bare
                  label={`Horas da etapa ${i + 1}`}
                  value={s.hours}
                  onChange={(v) => patchStep(p.id, s.id, { hours: v })}
                  placeholder="–"
                  className={cn(EDIT, 'h-[21px] w-full bg-transparent px-1 text-right font-mono')}
                />
                {p.billing === 'steps' && (
                  <MoneyInput
                    bare
                    label={`Valor da etapa ${i + 1}`}
                    value={s.amount}
                    onChange={(v) => patchStep(p.id, s.id, { amount: v })}
                    className={cn(EDIT, 'h-[21px] w-full bg-transparent px-1 text-right font-mono')}
                  />
                )}
                {p.billing === 'hourly' && (
                  <span className="text-right font-mono">{formatMoney(totals.stepAmounts[i] ?? 0)}</span>
                )}
                {!locked && (
                  <IconButton
                    label={`Ações da etapa ${i + 1}`}
                    onClick={(e) => stepMenu(e.currentTarget, s.id, i)}
                    className="absolute -right-10 top-2 opacity-0 focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
                  >
                    <MoreHorizontal size={15} />
                  </IconButton>
                )}
              </li>
            ))}
          </ol>
          <div
            role="group"
            aria-label="Total"
            className={cn('grid items-center gap-x-3 py-2 font-bold', columns)}
          >
            <span />
            <span>
              {!locked && (
                <button
                  type="button"
                  onClick={() => addStep(p.id)}
                  className="-ml-1.5 inline-flex h-7 items-center gap-1.5 rounded-md px-1.5 font-semibold text-[var(--brand)] hover:bg-[#4338ca14]"
                >
                  <Plus size={14} /> Etapa
                </button>
              )}
            </span>
            <span className="text-right font-mono">{totals.hours ? `${comma(totals.hours)} h` : ''}</span>
            {showValues && <span className="text-right font-mono">{formatMoney(totals.total)}</span>}
          </div>
        </section>

        <div className="flex flex-wrap gap-2.5">
          {p.weeks ? (
            <Box label="Prazo">
              {comma(p.weeks)} {p.weeks === 1 ? 'semana' : 'semanas'}
            </Box>
          ) : null}
          {p.billing === 'hourly' && p.hourlyRate > 0 && (
            <Box label="Valor por hora">{formatMoney(p.hourlyRate)}</Box>
          )}
          {totals.entry > 0 && (
            <Box label={`Entrada (${comma(p.entryPercent)}%)`}>{formatMoney(totals.entry)}</Box>
          )}
          <Box label="Investimento total" strong>
            {formatMoney(totals.total)}
          </Box>
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Lines label="Condições" value={p.terms} onChange={(v) => set('terms', v)} />
          <Lines label="Fora do escopo" value={p.outOfScope} onChange={(v) => set('outOfScope', v)} />
        </div>

        <div aria-hidden="true" className="mt-9 flex gap-9 text-xs text-[#5b6170]">
          <div className="flex-1 border-t border-[#16181d] pt-1">{branding.name || branding.brand}</div>
          <div className="flex-1 border-t border-[#16181d] pt-1">{p.client || 'Cliente'} · aceite e data</div>
        </div>
      </fieldset>
    </div>
  )
}

/** Texto da folha: cresce com o conteúdo e só parece um campo quando o mouse passa ou ele está em uso. */
function Text({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      rows={1}
      {...props}
      className={cn(
        EDIT,
        'field-sizing-content -mx-1.5 block w-[calc(100%+12px)] resize-none bg-transparent px-1.5 [overflow-wrap:anywhere]',
        className,
      )}
    />
  )
}

function Box({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div
      className={cn(
        'min-w-[140px] flex-1 rounded-[7px] px-3.5 py-2.5',
        strong ? 'bg-[var(--brand)] text-white' : 'bg-[#f3f4f7]',
      )}
    >
      <div className="text-xs">{label}</div>
      <div className="whitespace-nowrap font-mono text-[17px] font-bold">{children}</div>
    </div>
  )
}

/** Um item por linha: mostra a lista como no PDF; ao clicar, vira texto. */
function Lines({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (value: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!editing || !field.current) return
    field.current.focus()
    field.current.setSelectionRange(field.current.value.length, field.current.value.length)
  }, [editing])
  const items = linesOf(value)
  return (
    <section>
      <h3 className={HEADING}>{label}</h3>
      {editing ? (
        <textarea
          ref={field}
          aria-label={`${label} (um item por linha)`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => setEditing(false)}
          className={cn(
            EDIT,
            'field-sizing-content -mx-1.5 block min-h-16 w-[calc(100%+12px)] resize-none px-1.5',
          )}
        />
      ) : (
        <button
          type="button"
          aria-label={`Editar ${label.toLowerCase()}`}
          onClick={() => setEditing(true)}
          className={cn(EDIT, '-mx-1.5 block min-h-10 w-[calc(100%+12px)] px-1.5 text-left align-top')}
        >
          {items.length ? (
            <ul className="list-disc pl-4">
              {items.map((item, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-[#6b7280]">Um item por linha. Em branco, não aparece no PDF.</span>
          )}
        </button>
      )}
    </section>
  )
}
