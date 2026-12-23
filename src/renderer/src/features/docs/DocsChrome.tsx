import { FileText, Import, Plus } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useDocs, type DocsMode } from './docs-store'

const MODES: Array<[DocsMode, string, string]> = [
  ['read', 'Leitura', 'Só ler (Ctrl+E alterna com Editar)'],
  ['edit', 'Editar', 'Editar vendo o resultado'],
  ['split', 'Lado a lado', 'Markdown à esquerda, resultado à direita'],
  ['source', 'Markdown', 'Editar o Markdown puro'],
]

export function ModeSwitch() {
  const mode = useDocs((s) => s.mode)
  return (
    <div role="group" aria-label="Modo" className="flex flex-none gap-0.5 rounded-lg bg-surface-2 p-0.5">
      {MODES.map(([id, label, hint]) => (
        <button
          key={id}
          type="button"
          aria-pressed={mode === id}
          title={hint}
          onClick={() => useDocs.getState().setMode(id)}
          className={cn(
            'h-6 whitespace-nowrap rounded-md px-2 text-xs font-medium',
            mode === id ? 'bg-surface-1 text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function Welcome({
  hasDocs,
  onNew,
  onImport,
}: {
  hasDocs: boolean
  onNew: () => void
  onImport: () => void
}) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <FileText size={28} className="text-hue" />
      <h2 className="text-base font-semibold">
        {hasDocs ? 'Escolha um documento' : 'Nenhum documento ainda'}
      </h2>
      <p className="max-w-md text-ink-muted">
        {hasDocs
          ? 'Abra um documento na lista ou crie um novo a partir de um modelo (ADR, RFC, postmortem, runbook…).'
          : 'Crie o primeiro a partir de um modelo, ou traga os documentos que você já tem no Tech Lead Docs.'}
      </p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={onNew} icon={<Plus size={14} />}>
          Novo documento
        </Button>
        {!hasDocs && (
          <Button variant="outline" onClick={onImport} icon={<Import size={14} />}>
            Importar do Tech Lead Docs
          </Button>
        )}
      </div>
    </div>
  )
}
