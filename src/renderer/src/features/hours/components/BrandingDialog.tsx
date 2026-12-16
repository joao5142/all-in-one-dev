import { useState } from 'react'
import { DEFAULT_BRANDING, type HoursBranding } from '@shared/hours'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/lib/cn'
import { useHours } from '../hours-store'
import { FIELD } from './CommitInput'

const ACCENTS = ['#4338ca', '#0f766e', '#b45309', '#16181d']
const LABEL = 'flex flex-col gap-1 text-xs text-ink-muted'

/** Marca e dados do prestador que saem no topo e no rodapé do PDF. */
export function BrandingDialog({ branding, onClose }: { branding: HoursBranding; onClose: () => void }) {
  const saveBranding = useHours((s) => s.saveBranding)
  const [form, setForm] = useState(branding)
  const set = (patch: Partial<HoursBranding>) => setForm({ ...form, ...patch })

  return (
    <Modal
      title="Dados do relatório"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            onClick={async () => {
              await saveBranding(form)
              onClose()
            }}
          >
            Salvar
          </Button>
        </>
      }
    >
      <label className={LABEL}>
        Marca no topo
        <input
          value={form.brand}
          onChange={(e) => set({ brand: e.target.value })}
          placeholder={DEFAULT_BRANDING.brand}
          className={cn(FIELD, 'w-full font-mono')}
        />
      </label>
      <label className={LABEL}>
        Nome ou razão social
        <input
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          className={cn(FIELD, 'w-full')}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          CNPJ ou CPF
          <input
            value={form.document}
            onChange={(e) => set({ document: e.target.value })}
            placeholder="CNPJ 00.000.000/0001-00"
            className={cn(FIELD, 'w-full')}
          />
        </label>
        <label className={LABEL}>
          E-mail
          <input
            value={form.email}
            onChange={(e) => set({ email: e.target.value })}
            className={cn(FIELD, 'w-full')}
          />
        </label>
      </div>
      <div className={LABEL}>
        Cor de destaque
        <div className="flex items-center gap-2">
          {ACCENTS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Cor ${color}`}
              aria-pressed={form.accent === color}
              onClick={() => set({ accent: color })}
              style={{ background: color }}
              className={cn(
                'h-7 w-7 rounded-full border-2',
                form.accent === color ? 'border-ink' : 'border-transparent',
              )}
            />
          ))}
          <input
            type="color"
            aria-label="Outra cor"
            value={form.accent}
            onChange={(e) => set({ accent: e.target.value })}
            className="h-7 w-10 cursor-pointer rounded-sm border border-line bg-bg"
          />
        </div>
      </div>
    </Modal>
  )
}
