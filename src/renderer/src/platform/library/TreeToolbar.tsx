import type { ReactNode } from 'react'
import { FolderPlus, Search } from 'lucide-react'
import { validateName, type LibraryArea } from '@shared/library'
import { prompt } from '@/components/ui/dialogs'
import { useLibrary } from './library-store'

/** Busca e "Nova pasta" em cima da árvore. A busca filtra a árvore, com as pastas do resultado abertas. */
export function TreeToolbar({
  area,
  id,
  label,
  query,
  onQuery,
  children,
}: {
  area: LibraryArea
  /** Id do campo, para o atalho Ctrl+F. */
  id: string
  label: string
  query: string
  onQuery: (query: string) => void
  children?: ReactNode
}) {
  // Sempre na raiz: dentro de outra pasta, é pelo botão direito dela.
  const newFolder = async () => {
    const name = await prompt({
      title: 'Nova pasta',
      label: 'Nome',
      confirmLabel: 'Criar',
      validate: validateName,
    })
    if (name) await useLibrary.getState().createFolder(area, '', name)
  }
  return (
    <div className="flex flex-none flex-col gap-2 px-3.5 pb-2 pt-3.5">
      <div className="flex gap-2">
        <label className="flex h-[34px] min-w-0 flex-1 items-center gap-2 rounded-lg border border-line bg-surface-1 px-2.5 focus-within:border-ink-faint">
          <Search size={14} className="flex-none text-ink-muted" />
          <input
            id={id}
            type="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && onQuery('')}
            aria-label={label}
            placeholder={label}
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-hidden placeholder:text-ink-muted"
          />
        </label>
        <button
          type="button"
          aria-label="Nova pasta"
          title="Nova pasta"
          onClick={() => void newFolder()}
          className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-lg border border-line bg-surface-2 hover:bg-surface-3"
        >
          <FolderPlus size={16} />
        </button>
      </div>
      {children}
    </div>
  )
}
