import { BookOpenText, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { useWiki, type WikiMode } from '../wiki-store'
import { titleOf } from '../wiki-search'

export function ModeSwitch() {
  const mode = useWiki((s) => s.mode)
  const item = (id: WikiMode, label: string, hint: string) => (
    <button
      type="button"
      aria-pressed={mode === id}
      title={hint}
      onClick={() => useWiki.getState().setMode(id)}
      className={cn(
        'h-full px-3 text-[13px]',
        mode === id ? 'bg-surface-2 font-semibold text-ink' : 'text-ink-muted hover:text-ink',
      )}
    >
      {label}
    </button>
  )
  return (
    <div role="group" aria-label="Modo" className="flex h-8 overflow-hidden rounded-lg border border-line">
      {item('read', 'Leitura', 'Só ler (Ctrl+E alterna com Editar)')}
      {item('edit', 'Editar', 'Editar vendo o resultado, como no Obsidian')}
      {item('source', 'Markdown', 'Editar o Markdown puro')}
    </div>
  )
}

export function TabBar({ tabs, active }: { tabs: string[]; active: string | null }) {
  return (
    <div
      role="tablist"
      aria-label="Notas abertas"
      className="flex flex-none overflow-x-auto border-b border-line bg-surface-1"
    >
      {tabs.map((t) => {
        const on = t === active
        return (
          <div
            key={t}
            className={cn(
              'group flex max-w-[240px] flex-none items-center gap-1 border-r border-line pl-3 pr-1',
              on ? 'bg-bg shadow-[inset_0_2px_0_rgb(var(--hue))]' : 'hover:bg-surface-2/60',
            )}
          >
            <button
              type="button"
              role="tab"
              aria-selected={on}
              title={t}
              onClick={() => void useWiki.getState().open(t)}
              onAuxClick={(e) => e.button === 1 && useWiki.getState().close(t)}
              className={cn(
                'h-9 min-w-0 truncate text-[13px]',
                on ? 'font-semibold text-ink' : 'text-ink-muted',
              )}
            >
              {titleOf(t)}
            </button>
            <button
              type="button"
              aria-label={`Fechar ${titleOf(t)}`}
              onClick={() => useWiki.getState().close(t)}
              className={cn(
                'flex h-6 w-6 flex-none items-center justify-center rounded-sm text-ink-faint hover:bg-surface-3 hover:text-ink',
                !on && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
              )}
            >
              <X size={12} />
            </button>
          </div>
        )
      })}
    </div>
  )
}

export function Crumbs({ path, className }: { path: string; className?: string }) {
  const parts = path.split('/')
  return (
    <div className={cn('flex flex-wrap items-center gap-1 text-xs text-ink-muted', className)}>
      {parts.map((p, i) => (
        <span key={i} className={i === parts.length - 1 ? 'text-ink' : undefined}>
          {i === parts.length - 1 ? titleOf(p) : p}
          {i < parts.length - 1 && <span className="pl-1 text-ink-faint">/</span>}
        </span>
      ))}
    </div>
  )
}

export function Welcome({ hasNotes, onNew }: { hasNotes: boolean; onNew: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <BookOpenText size={28} className="text-hue" />
      <h2 className="text-base font-semibold">{hasNotes ? 'Escolha uma nota' : 'Sua Wiki está vazia'}</h2>
      <p className="max-w-md text-ink-muted">
        {hasNotes
          ? 'Abra uma nota na árvore ao lado ou busque pelo conteúdo. Ctrl+clique num link abre em outra aba.'
          : 'Coloque um cofre do Obsidian dentro da pasta Wiki da biblioteca, ou crie a primeira nota.'}
      </p>
      <Button onClick={onNew} icon={<Plus size={14} />}>
        Nova nota
      </Button>
    </div>
  )
}
