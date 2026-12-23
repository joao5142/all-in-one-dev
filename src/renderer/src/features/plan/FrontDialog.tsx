import { useEffect, useState } from 'react'
import { Flag } from 'lucide-react'
import type { HoursProject } from '@shared/hours'
import { useTasks } from '@/features/focus'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { Field, INPUT } from './Field'
import { frontStyle } from './front-tone'
import type { Front } from './plan-logic'
import { FRONT_TONES, usePlan } from './plan-store'

const TONE_NAMES = ['Azul', 'Verde', 'Âmbar', 'Roxo', 'Vinho', 'Oliva', 'Petróleo']

export function FrontDialog({ front, onClose }: { front: Front | null; onClose: () => void }) {
  const fronts = usePlan((s) => s.fronts)
  const [name, setName] = useState(front?.name ?? '')
  const [tone, setTone] = useState(
    () =>
      front?.tone ?? [0, 1, 2, 3, 4, 5, 6].find((i) => !fronts.some((f) => !f.archived && f.tone === i)) ?? 0,
  )
  const [project, setProject] = useState(front?.hoursProject ?? '')
  const [projects, setProjects] = useState<HoursProject[]>([])

  useEffect(() => {
    api.hours
      .config()
      .then((c) =>
        setProjects(c.projects.filter((p) => p.status === 'active' || p.id === front?.hoursProject)),
      )
      .catch(() => undefined)
  }, [front])

  const remove = async () => {
    if (!front) return
    const count = useTasks.getState().tasks.filter((t) => t.front === front.id).length
    const ok = await confirm({
      title: `Excluir a frente ${front.name}?`,
      message: count
        ? 'As atividades dela continuam no Plano, sem frente. O que cada semana entregou é apagado.'
        : 'O que cada semana entregou é apagado.',
      confirmLabel: 'Excluir',
      danger: true,
    })
    if (!ok) return
    usePlan.getState().removeFront(front.id)
    onClose()
  }

  return (
    <Modal
      title={front ? 'Editar frente' : 'Nova frente'}
      subtitle="Um cliente, um produto ou a própria empresa"
      icon={<Flag size={18} />}
      onClose={onClose}
      footerStart={
        front && (
          <div className="flex gap-2">
            <Button
              onClick={() => {
                usePlan.getState().saveFront({ ...front, archived: true })
                onClose()
              }}
            >
              Arquivar
            </Button>
            <Button variant="danger" onClick={() => void remove()}>
              Excluir
            </Button>
          </div>
        )
      }
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" type="submit" form="plan-front" disabled={!name.trim()}>
            Salvar
          </Button>
        </>
      }
    >
      <form
        id="plan-front"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          usePlan.getState().saveFront({ id: front?.id, name, tone, hoursProject: project || null })
          onClose()
        }}
      >
        <Field label="Nome">
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Portal do cliente"
            className={INPUT}
          />
        </Field>
        <div role="group" aria-label="Cor" className="flex flex-col gap-1.5">
          <span className="text-xs text-ink-muted">Cor</span>
          <div className="flex gap-1.5">
            {Array.from({ length: FRONT_TONES }, (_, i) => (
              <button
                key={i}
                type="button"
                aria-label={TONE_NAMES[i]}
                aria-pressed={tone === i}
                onClick={() => setTone(i)}
                style={frontStyle({ tone: i })}
                className={cn(
                  'flex h-8 w-8 items-center justify-center rounded-full border-2',
                  tone === i ? 'border-[var(--front)]' : 'border-transparent hover:border-line',
                )}
              >
                <span className="h-[22px] w-[22px] rounded-full bg-[var(--front)]" />
              </button>
            ))}
          </div>
        </div>
        <Field label="Projeto nas Horas (onde o tempo é lançado)">
          <select value={project} onChange={(e) => setProject(e.target.value)} className={INPUT}>
            <option value="">Escolher ao fechar o dia</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      </form>
    </Modal>
  )
}
