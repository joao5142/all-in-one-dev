import { useMemo, useState } from 'react'
import { Copy, FolderInput, FolderOpen, FolderPlus, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { DOC_STATUSES, type DocMeta, type DocStatus } from '@shared/docs'
import { baseName, validateName } from '@shared/library'
import { IconButton } from '@/components/ui/Button'
import { openContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { confirm, prompt } from '@/components/ui/dialogs'
import { useLibrary } from '@/platform/library/library-store'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { typeInfo } from './doc-types'
import { deleteDoc, duplicateDoc, renameDoc } from './doc-actions'
import { useDocs } from './docs-store'
import { StatusDot, TypeBadge } from './parts'

const AREA = 'docs'

export interface DocItem {
  path: string
  title: string
  folder: string
  mtime: number
  meta: DocMeta
  /** Texto em minúsculas, para a busca. */
  haystack: string
}

interface DocListProps {
  docs: DocItem[]
  /** Todas as pastas de Docs/ (para mostrar também as vazias e para "Mover para"). */
  folders: string[]
  active: string | null
  onNew: (folder: string) => void
}

/** Lista compacta: uma linha por documento (selo, título, status), agrupada por pasta. */
export function DocList({ docs, folders, active, onNew }: DocListProps) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<DocStatus | ''>('')

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtering = Boolean(q || status)
    const shown = docs.filter((d) => (!status || d.meta.status === status) && (!q || d.haystack.includes(q)))
    const names = [...new Set([...folders, ...shown.map((d) => d.folder)])].sort((a, b) =>
      a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }),
    )
    return names
      .map((folder) => ({
        folder,
        docs: shown.filter((d) => d.folder === folder).sort((a, b) => b.mtime - a.mtime),
      }))
      .filter((g) => g.docs.length > 0 || (!filtering && g.folder !== ''))
  }, [docs, folders, query, status])

  const newFolder = async () => {
    const name = await prompt({ title: 'Nova pasta em Docs', label: 'Nome', validate: validateName })
    if (name) await useLibrary.getState().createFolder(AREA, '', name)
  }

  const docMenu = (d: DocItem): MenuEntry[] => [
    { label: 'Renomear', icon: <Pencil size={14} />, onSelect: () => void renameDoc(d.path) },
    { label: 'Duplicar', icon: <Copy size={14} />, onSelect: () => void duplicateDoc(d.path) },
    'separator',
    ...['', ...folders]
      .filter((f) => f !== d.folder)
      .slice(0, 12)
      .map<MenuEntry>((f) => ({
        label: `Mover para ${f || 'Sem pasta'}`,
        icon: <FolderInput size={14} />,
        onSelect: () => void useLibrary.getState().move(AREA, d.path, f),
      })),
    'separator',
    {
      label: 'Mostrar na pasta',
      icon: <FolderOpen size={14} />,
      onSelect: () => void api.library.reveal(AREA, d.path),
    },
    { label: 'Excluir', icon: <Trash2 size={14} />, danger: true, onSelect: () => void deleteDoc(d.path) },
  ]

  const folderMenu = (folder: string, count: number): MenuEntry[] => [
    { label: 'Novo documento aqui', icon: <Plus size={14} />, onSelect: () => onNew(folder) },
    {
      label: 'Renomear pasta',
      icon: <Pencil size={14} />,
      onSelect: async () => {
        const name = await prompt({
          title: 'Renomear pasta',
          defaultValue: baseName(folder),
          validate: validateName,
        })
        if (name) await useLibrary.getState().rename(AREA, folder, name)
      },
    },
    {
      label: 'Mostrar na pasta',
      icon: <FolderOpen size={14} />,
      onSelect: () => void api.library.reveal(AREA, folder),
    },
    {
      label: 'Excluir pasta',
      icon: <Trash2 size={14} />,
      danger: true,
      onSelect: async () => {
        const ok = await confirm({
          title: `Excluir a pasta "${folder}"?`,
          message: `${count} documento(s) e os anexos dela vão para a lixeira do sistema.`,
          confirmLabel: 'Excluir',
          danger: true,
        })
        if (!ok) return
        const open = useDocs.getState().active
        if (open && (open === folder || open.startsWith(folder + '/'))) useDocs.getState().close()
        await useLibrary.getState().trash(AREA, folder)
      },
    },
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-none items-center gap-1.5 p-2.5 pb-1.5">
        <label className="relative block min-w-0 flex-1">
          <span className="sr-only">Buscar documentos</span>
          <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
          <input
            id="docs-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
            placeholder={`Buscar em ${docs.length} documentos…`}
            className="h-8 w-full rounded-lg border border-line bg-surface-1 pl-8 pr-2.5 outline-hidden focus:border-ink-faint"
          />
        </label>
        <IconButton label="Nova pasta" className="h-8 w-8" onClick={() => void newFolder()}>
          <FolderPlus size={15} />
        </IconButton>
      </div>
      <div
        className="flex flex-none flex-wrap gap-1 px-2.5 pb-1.5"
        role="group"
        aria-label="Filtrar por status"
      >
        {(['', ...DOC_STATUSES] as const).map((s) => (
          <button
            key={s || 'all'}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={cn(
              'h-6 flex-none rounded-full border px-2 text-[11px]',
              status === s
                ? 'border-hue/50 bg-hue/10 font-semibold text-ink'
                : 'border-transparent text-ink-muted hover:bg-surface-2',
            )}
          >
            {s || 'Todos'}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
        {groups.map((g) => (
          <section
            key={g.folder || '/'}
            aria-label={g.folder || 'Sem pasta'}
            className="flex flex-col gap-0.5"
          >
            <h2
              onContextMenu={
                g.folder ? (e) => openContextMenu(e, folderMenu(g.folder, g.docs.length)) : undefined
              }
              className="group flex items-center gap-1 px-2 pb-0.5 pt-2.5 text-xs font-semibold text-ink-faint"
              title={g.folder ? 'Botão direito: renomear, excluir, novo documento' : undefined}
            >
              <span className="min-w-0 flex-1 truncate">
                {g.folder || 'Sem pasta'} · {g.docs.length}
              </span>
              <button
                type="button"
                aria-label={`Novo documento em ${g.folder || 'Docs'}`}
                title="Novo documento aqui"
                onClick={() => onNew(g.folder)}
                className="flex h-5 w-5 flex-none items-center justify-center rounded-sm text-ink-faint opacity-0 hover:bg-surface-2 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
              >
                <Plus size={13} />
              </button>
            </h2>
            {g.docs.map((d) => {
              const on = d.path === active
              return (
                <button
                  key={d.path}
                  type="button"
                  aria-current={on ? 'true' : undefined}
                  title={`${d.title} · ${typeInfo(d.meta.type).name}`}
                  onClick={() => void useDocs.getState().open(d.path)}
                  onContextMenu={(e) => openContextMenu(e, docMenu(d))}
                  className={cn(
                    'flex items-center gap-2 rounded-lg px-2 py-[7px] text-left',
                    on ? 'bg-hue/10' : 'hover:bg-surface-2/60',
                  )}
                >
                  <TypeBadge type={d.meta.type} />
                  <span className={cn('min-w-0 flex-1 truncate', on && 'font-semibold')}>{d.title}</span>
                  <StatusDot status={d.meta.status} />
                </button>
              )
            })}
          </section>
        ))}
        {groups.length === 0 && (
          <p className="px-2 py-4 text-ink-muted">
            {docs.length === 0 ? 'Nenhum documento ainda.' : 'Nenhum documento com esse filtro.'}
          </p>
        )}
      </div>
    </div>
  )
}
