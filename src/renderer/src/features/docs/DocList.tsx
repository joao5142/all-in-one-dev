import { useMemo, useState } from 'react'
import { Copy } from 'lucide-react'
import { DOC_STATUSES, STATUS_LABEL, type DocMeta, type DocStatus } from '@shared/docs'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { TreeToolbar } from '@/platform/library/TreeToolbar'
import { cn } from '@/lib/cn'
import { typeInfo } from './doc-types'
import { duplicateDoc } from './doc-actions'
import { AREA, isDoc, reserved } from './docs-paths'
import { useDocs } from './docs-store'
import { STATUS_TEXT, TypeBadge } from './parts'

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
  active: string | null
  onNew: (folder: string) => void
}

const visibleFolder = (path: string): boolean => !reserved(path)

/** A árvore vai mexer num arquivo ou pasta: grava o aberto, e fecha se for para a lixeira. */
async function beforeChange(path: string, change: 'move' | 'trash'): Promise<void> {
  await useDocs.getState().flush()
  const open = useDocs.getState().active
  if (change === 'trash' && open && (open === path || open.startsWith(path + '/'))) useDocs.getState().close()
}

/** Pastas dos Docs, com o tipo e a situação de cada documento. */
export function DocList({ docs, active, onNew }: DocListProps) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<DocStatus | ''>('')
  const [type, setType] = useState('')

  const byPath = useMemo(() => new Map(docs.map((d) => [d.path, d])), [docs])
  const types = useMemo(
    () =>
      [...new Set(docs.map((d) => d.meta.type))]
        .map((id) => ({ id, name: typeInfo(id).name }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [docs],
  )
  const only = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q && !status && !type) return null
    return new Set(
      docs
        .filter(
          (d) =>
            (!status || d.meta.status === status) &&
            (!type || `t:${d.meta.type}` === type) &&
            (!q || d.haystack.includes(q)),
        )
        .map((d) => d.path),
    )
  }, [docs, query, status, type])

  return (
    <LibraryTree
      area={AREA}
      title="Documentos"
      rootLabel={null}
      fileFilter={isDoc}
      folderFilter={visibleFolder}
      only={only}
      activeFile={active}
      onOpenFile={(p) => void useDocs.getState().open(p)}
      onNewFile={onNew}
      newFile={{ label: 'Novo documento', defaultName: '' }}
      fileRow={(n) => {
        const doc = byPath.get(n.path)
        const label = n.name.replace(/\.md$/i, '')
        if (!doc) return { label }
        const { type: id, status: s } = doc.meta
        return {
          label,
          mark: <TypeBadge type={id} />,
          // Rascunho é o comum: só o que foge disso aparece escrito.
          end: s !== 'Draft' && <span className={cn('font-medium', STATUS_TEXT[s])}>{STATUS_LABEL[s]}</span>,
          hint: `${label} · ${typeInfo(id).name} · ${STATUS_LABEL[s]}`,
        }
      }}
      fileOrder={(a, b) => b.mtime - a.mtime}
      fileMenu={(path) => [
        { label: 'Duplicar', icon: <Copy size={14} />, onSelect: () => void duplicateDoc(path) },
      ]}
      beforeChange={beforeChange}
      importFilters={[{ name: 'Markdown', extensions: ['md'] }]}
      emptyText={only ? 'Nenhum documento com esse filtro.' : 'Nenhum documento ainda.'}
      className="h-full"
      header={
        <TreeToolbar
          area={AREA}
          id="docs-search"
          label="Buscar nos documentos"
          query={query}
          onQuery={setQuery}
        >
          <div className="flex gap-2">
            <Filter label="Filtrar por tipo" value={type} onChange={setType} all="Todos os tipos">
              {types.map((t) => [`t:${t.id}`, t.name])}
            </Filter>
            <Filter
              label="Filtrar por status"
              value={status}
              onChange={(v) => setStatus(v as DocStatus | '')}
              all="Todos os status"
            >
              {DOC_STATUSES.map((s) => [s, STATUS_LABEL[s]])}
            </Filter>
          </div>
        </TreeToolbar>
      }
    />
  )
}

function Filter({
  label,
  value,
  all,
  onChange,
  children,
}: {
  label: string
  value: string
  all: string
  onChange: (value: string) => void
  children: Array<[string, string]>
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'h-[30px] min-w-0 flex-1 rounded-lg border bg-surface-1 px-2 text-xs',
        value ? 'border-hue/60 font-medium text-ink' : 'border-line text-ink-muted',
      )}
    >
      <option value="">{all}</option>
      {children.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  )
}
