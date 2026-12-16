import { FolderOpen, FolderPlus, Trash2 } from 'lucide-react'
import { useEffect } from 'react'
import { BILLING_LABEL, type BillingMode, type HoursProject, type ProjectInput } from '@shared/hours'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useAssistant } from '@/features/assistant'
import { useHours } from '../hours-store'
import { moneyField, readMoney } from '../hours-ui'
import { CommitInput, FIELD } from './CommitInput'

const LABEL = 'flex flex-col gap-1 text-xs text-ink-muted'
const MODES: BillingMode[] = ['hourly', 'fixed', 'log']
const MODE_HINT: Record<BillingMode, string> = {
  hourly: 'Cada lançamento tem horas; o valor do mês é horas × valor por hora.',
  fixed:
    'Horas e valor por hora ficam fora da tabela e do PDF. O valor fixo é opcional: se preencher, sai no PDF.',
  log: 'Só o que foi feito em cada dia, sem horas nem valor.',
}

/** Ajustes do projeto numa janela (aberta pelo menu ⋯ das Horas e por Ajustes). */
export function ProjectDialog({ project, onClose }: { project: HoursProject; onClose: () => void }) {
  return (
    <Modal
      title={`Projeto · ${project.name}`}
      onClose={onClose}
      footer={<Button onClick={onClose}>Fechar</Button>}
    >
      <ProjectPanel project={project} />
    </Modal>
  )
}

/** Dados do projeto e a forma de cobrança, que decide as colunas da tabela e do PDF. */
export function ProjectPanel({ project }: { project: HoursProject }) {
  const saveProject = useHours((s) => s.saveProject)
  const removeProject = useHours((s) => s.removeProject)
  const save = (patch: ProjectInput) => void saveProject({ id: project.id, ...patch })
  const saveMoney = (key: 'hourlyRate' | 'fixedAmount', text: string) => {
    const value = readMoney(text)
    if (value !== undefined) save({ [key]: key === 'hourlyRate' ? (value ?? 0) : value })
  }

  return (
    <section className="flex flex-col gap-3">
      <label className={LABEL}>
        Nome
        <CommitInput value={project.name} onCommit={(name) => save({ name })} />
      </label>
      <label className={LABEL}>
        Cliente
        <CommitInput
          value={project.client}
          placeholder="Como sai no relatório"
          onCommit={(client) => save({ client })}
        />
      </label>
      <label className={LABEL}>
        Situação
        <select
          value={project.status}
          onChange={(e) => save({ status: e.target.value as HoursProject['status'] })}
          className={cn(FIELD, 'w-full')}
        >
          <option value="active">Em andamento</option>
          <option value="done">Concluído</option>
        </select>
      </label>

      <div className={LABEL}>
        Cobrança
        <div
          role="group"
          aria-label="Cobrança"
          className="flex overflow-hidden rounded-lg border border-line"
        >
          {MODES.map((mode) => {
            const active = project.billing === mode
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => save({ billing: mode })}
                className={cn(
                  'h-8 flex-1 whitespace-nowrap px-1 text-xs',
                  active ? 'bg-accent font-semibold text-on-accent' : 'text-ink-muted hover:bg-surface-2',
                )}
              >
                {BILLING_LABEL[mode]}
              </button>
            )
          })}
        </div>
        <span>{MODE_HINT[project.billing]}</span>
      </div>

      {project.billing === 'hourly' && (
        <div className="grid grid-cols-2 gap-2">
          <label className={LABEL}>
            Serviço
            <CommitInput
              value={project.service}
              placeholder="Full Stack"
              onCommit={(service) => save({ service })}
            />
          </label>
          <label className={LABEL}>
            Valor/hora (R$)
            <CommitInput
              value={moneyField(project.hourlyRate)}
              inputMode="decimal"
              className="text-right font-mono"
              onCommit={(text) => saveMoney('hourlyRate', text)}
            />
          </label>
        </div>
      )}
      {project.billing === 'fixed' && (
        <label className={LABEL}>
          Valor fixo do mês (R$)
          <CommitInput
            value={moneyField(project.fixedAmount)}
            inputMode="decimal"
            placeholder="Opcional"
            className="font-mono"
            onCommit={(text) => saveMoney('fixedAmount', text)}
          />
        </label>
      )}
      <label className={LABEL}>
        Horas orçadas
        <CommitInput
          value={project.budgetHours ? String(project.budgetHours).replace('.', ',') : ''}
          inputMode="decimal"
          placeholder="Da proposta aprovada"
          className="font-mono"
          onCommit={(text) => save({ budgetHours: text.trim() ? Number(text.replace(',', '.')) : null })}
        />
        <span>
          Avisa ao chegar em 80% e ao passar. Vazio: usa a soma das etapas da proposta aprovada ligada.
        </span>
      </label>
      {project.billing !== 'hourly' && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={project.trackHours}
            onChange={(e) => save({ trackHours: e.target.checked })}
            className="accent-(--tool)"
          />
          Registrar horas só para mim
        </label>
      )}
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={project.showSummaryInPdf}
          onChange={(e) => save({ showSummaryInPdf: e.target.checked })}
          className="accent-(--tool)"
        />
        Mostrar o resumo no PDF
      </label>

      <SourcesField project={project} onChange={(sources) => save({ sources })} />

      <div className="flex flex-wrap gap-2 pt-1">
        <Button size="sm" icon={<FolderOpen size={13} />} onClick={() => void api.hours.reveal(project.id)}>
          Abrir pasta
        </Button>
        <Button
          size="sm"
          variant="ghost"
          icon={<Trash2 size={13} />}
          onClick={async () => {
            const ok = await confirm({
              title: `Remover o projeto ${project.name}?`,
              message: 'Ele sai da lista. Os arquivos de lançamentos continuam na pasta do projeto.',
              confirmLabel: 'Remover',
              danger: true,
            })
            if (ok) await removeProject(project.id)
          }}
        >
          Remover
        </Button>
      </div>
    </section>
  )
}

/**
 * Repositórios que o assistente usa para levantar o que foi feito neste projeto.
 * As pastas em si são liberadas (somente leitura) nos Ajustes do assistente;
 * aqui só se escolhe quais pertencem a este projeto.
 */
function SourcesField({
  project,
  onChange,
}: {
  project: HoursProject
  onChange: (sources: string[]) => void
}) {
  const status = useAssistant((s) => s.status)
  const loadStatus = useAssistant((s) => s.loadStatus)
  useEffect(() => {
    if (!status) void loadStatus()
  }, [status, loadStatus])
  const roots = status?.settings.readRoots ?? []
  const linked = new Set(project.sources.map((s) => s.toLowerCase()))
  const toggle = (name: string, on: boolean) =>
    onChange(
      on ? [...project.sources, name] : project.sources.filter((s) => s.toLowerCase() !== name.toLowerCase()),
    )

  const addFolder = async () => {
    const before = new Set(roots.map((r) => r.name))
    await useAssistant.getState().addReadFolder()
    const added = (useAssistant.getState().status?.settings.readRoots ?? []).find((r) => !before.has(r.name))
    if (added) onChange([...project.sources, added.name])
  }

  return (
    <div className={LABEL}>
      Fontes do assistente
      <span>
        Repositórios de onde o assistente tira o que você fez neste projeto (commits e conversas do Claude
        Code nessas pastas). Somente leitura.
      </span>
      <div className="flex flex-col gap-1 rounded-lg border border-line p-2 text-sm text-ink">
        {roots.length === 0 && <span className="text-xs text-ink-faint">Nenhuma pasta liberada ainda.</span>}
        {roots.map((r) => (
          <label key={r.name} className="flex min-w-0 items-center gap-2">
            <input
              type="checkbox"
              checked={linked.has(r.name.toLowerCase())}
              onChange={(e) => toggle(r.name, e.target.checked)}
              className="accent-(--tool)"
            />
            <span className="font-semibold">{r.name}</span>
            <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-muted" title={r.path}>
              {r.path}
            </span>
          </label>
        ))}
        <div>
          <Button size="sm" variant="ghost" icon={<FolderPlus size={13} />} onClick={() => void addFolder()}>
            Adicionar pasta…
          </Button>
        </div>
      </div>
    </div>
  )
}
