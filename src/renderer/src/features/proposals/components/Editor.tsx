import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { formatMoney } from '@shared/hours'
import { BILLING_LABEL, proposalTotals, type Proposal, type ProposalBilling } from '@shared/proposals'
import { IconButton } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { Field, INPUT, MoneyInput, NumberInput } from '../fields'
import { useProposals } from '../proposals-store'
import { AREA } from '../proposals-ui'

export function Editor({ proposal: p }: { proposal: Proposal }) {
  const { patch, patchStep, addStep, removeStep, moveStep } = useProposals.getState()
  const totals = proposalTotals(p)
  const set = <K extends keyof Proposal>(key: K, value: Proposal[K]) => patch(p.id, { [key]: value })
  const locked = p.status === 'approved'

  return (
    <main className="min-w-0 flex-1 overflow-y-auto">
      {/* O conteúdo fica num bloco sem altura fixa: dentro de um flex com rolagem, a tabela seria espremida. */}
      <div className="flex flex-col gap-4 px-6 py-5">
        {locked && (
          <p className="rounded-lg border border-ok/40 bg-ok/10 px-3 py-2 text-[13px]">
            Proposta aprovada. Para mudar o escopo, use “Duplicar como nova” e mantenha esta como foi aceita.
          </p>
        )}
        <fieldset disabled={locked} className="contents">
          <div className="flex flex-wrap gap-3">
            <Field label="Título" className="min-w-[260px] flex-2">
              <input
                value={p.title}
                onChange={(e) => set('title', e.target.value)}
                placeholder="Ex.: Portal do cooperado · módulo de guias"
                className={INPUT}
                autoFocus={!p.title}
              />
            </Field>
            <Field label="Cliente" className="min-w-[180px] flex-1">
              <input value={p.client} onChange={(e) => set('client', e.target.value)} className={INPUT} />
            </Field>
            <Field label="A quem vai" className="min-w-[160px] flex-1">
              <input
                value={p.contact}
                onChange={(e) => set('contact', e.target.value)}
                placeholder="A/C: Financeiro"
                className={INPUT}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <span id="billing-label" className="text-xs font-semibold text-ink-faint">
                Cobrança
              </span>
              <div
                role="radiogroup"
                aria-labelledby="billing-label"
                className="flex h-[34px] overflow-hidden rounded-lg border border-line"
              >
                {(Object.keys(BILLING_LABEL) as ProposalBilling[]).map((b) => (
                  <button
                    key={b}
                    type="button"
                    role="radio"
                    aria-checked={p.billing === b}
                    onClick={() => set('billing', b)}
                    className={cn(
                      'whitespace-nowrap px-3 text-[13px]',
                      p.billing === b ? 'bg-hue/15 font-semibold text-ink' : 'text-ink-muted hover:text-ink',
                    )}
                  >
                    {BILLING_LABEL[b]}
                  </button>
                ))}
              </div>
            </div>
            {p.billing === 'hourly' && (
              <Field label="Valor por hora" className="w-[130px]">
                <MoneyInput value={p.hourlyRate || null} onChange={(v) => set('hourlyRate', v ?? 0)} />
              </Field>
            )}
            {p.billing === 'fixed' && (
              <Field label="Valor total" className="w-[150px]">
                <MoneyInput value={p.fixedAmount} onChange={(v) => set('fixedAmount', v)} />
              </Field>
            )}
            <Field label="Entrada (%)" className="w-[96px]">
              <NumberInput
                value={p.entryPercent || null}
                onChange={(v) => set('entryPercent', Math.min(100, v ?? 0))}
                placeholder="0"
              />
            </Field>
            <Field label="Prazo (semanas)" className="w-[120px]">
              <NumberInput value={p.weeks} onChange={(v) => set('weeks', v)} placeholder="—" />
            </Field>
            <Field label="Emitida em" className="w-[150px]">
              <input
                type="date"
                value={p.issuedAt}
                onChange={(e) => e.target.value && set('issuedAt', e.target.value)}
                className={INPUT}
              />
            </Field>
            <Field label="Válida até" className="w-[150px]">
              <input
                type="date"
                value={p.validUntil}
                onChange={(e) => set('validUntil', e.target.value)}
                className={INPUT}
              />
            </Field>
          </div>

          <div className="overflow-hidden rounded-xl border border-line bg-surface-1">
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-xs text-ink-faint">
                  <th scope="col" className="w-7 border-b border-line py-2 pl-2.5 font-semibold">
                    #
                  </th>
                  <th scope="col" className="border-b border-line px-1 py-2 font-semibold">
                    Etapa
                  </th>
                  <th
                    scope="col"
                    className="w-[64px] border-b border-line px-1 py-2 pr-2.5 text-right font-semibold"
                  >
                    Horas
                  </th>
                  {p.billing !== 'fixed' && (
                    <th
                      scope="col"
                      className="w-[122px] border-b border-line px-1 py-2 pr-3 text-right font-semibold"
                    >
                      Valor
                    </th>
                  )}
                  <th scope="col" className="w-[70px] border-b border-line py-2">
                    <span className="sr-only">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {p.steps.map((s, i) => (
                  <tr key={s.id} className="group align-top">
                    <td className="border-b border-line py-2.5 pl-2.5 font-mono text-xs text-ink-faint">
                      {i + 1}
                    </td>
                    <td className="border-b border-line px-1 py-1.5">
                      <input
                        aria-label={`Título da etapa ${i + 1}`}
                        value={s.title}
                        onChange={(e) => patchStep(p.id, s.id, { title: e.target.value })}
                        placeholder="Ex.: API de guias e regras de glosa"
                        className="h-7 w-full rounded-sm bg-transparent px-1.5 font-semibold outline-hidden focus:bg-bg"
                      />
                      <input
                        aria-label={`Descrição da etapa ${i + 1}`}
                        value={s.description}
                        onChange={(e) => patchStep(p.id, s.id, { description: e.target.value })}
                        placeholder="Detalhe (opcional)"
                        className="h-6 w-full rounded-sm bg-transparent px-1.5 text-xs text-ink-muted outline-hidden focus:bg-bg"
                      />
                    </td>
                    <td className="border-b border-line px-1 py-1.5">
                      <NumberInput
                        label={`Horas da etapa ${i + 1}`}
                        value={s.hours}
                        onChange={(v) => patchStep(p.id, s.id, { hours: v })}
                        placeholder="—"
                        className="h-7 border-transparent bg-transparent focus:bg-bg"
                      />
                    </td>
                    {p.billing === 'steps' && (
                      <td className="border-b border-line px-1 py-1.5">
                        <MoneyInput
                          label={`Valor da etapa ${i + 1}`}
                          value={s.amount}
                          onChange={(v) => patchStep(p.id, s.id, { amount: v })}
                          className="h-7 border-transparent bg-transparent focus:bg-bg"
                        />
                      </td>
                    )}
                    {p.billing === 'hourly' && (
                      <td className="border-b border-line px-3 py-2.5 text-right font-mono">
                        {formatMoney(totals.stepAmounts[i] ?? 0)}
                      </td>
                    )}
                    <td className="border-b border-line px-1 py-2">
                      <span className="flex justify-end opacity-40 focus-within:opacity-100 group-hover:opacity-100">
                        <IconButton
                          className="h-6 w-[22px]"
                          label="Subir etapa"
                          disabled={i === 0}
                          onClick={() => moveStep(p.id, s.id, -1)}
                        >
                          <ArrowUp size={13} />
                        </IconButton>
                        <IconButton
                          className="h-6 w-[22px]"
                          label="Descer etapa"
                          disabled={i === p.steps.length - 1}
                          onClick={() => moveStep(p.id, s.id, 1)}
                        >
                          <ArrowDown size={13} />
                        </IconButton>
                        <IconButton
                          className="h-6 w-[22px]"
                          label="Remover etapa"
                          onClick={() => removeStep(p.id, s.id)}
                        >
                          <Trash2 size={13} />
                        </IconButton>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td />
                  <td className="px-2 py-2">
                    <button
                      type="button"
                      onClick={() => addStep(p.id)}
                      className="flex items-center gap-1 text-xs text-hue hover:underline"
                    >
                      <Plus size={12} /> Etapa
                    </button>
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">
                    {totals.hours ? `${String(totals.hours).replace('.', ',')} h` : ''}
                  </td>
                  {p.billing !== 'fixed' && (
                    <td className="px-3 py-2 text-right font-mono font-semibold">
                      {formatMoney(totals.total)}
                    </td>
                  )}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <Field label="Contexto (por que este trabalho)" className="col-span-2">
              <textarea value={p.context} onChange={(e) => set('context', e.target.value)} className={AREA} />
            </Field>
            <Field label="Condições (uma por linha)">
              <textarea value={p.terms} onChange={(e) => set('terms', e.target.value)} className={AREA} />
            </Field>
            <Field label="Fora do escopo (um item por linha)">
              <textarea
                value={p.outOfScope}
                onChange={(e) => set('outOfScope', e.target.value)}
                className={AREA}
              />
            </Field>
          </div>
        </fieldset>
      </div>
    </main>
  )
}
