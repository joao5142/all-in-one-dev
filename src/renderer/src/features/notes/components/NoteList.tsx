import { Tag } from '@/components/ui/Tag'
import { ResizablePane } from '@/components/ui/ResizablePane'
import type { MouseEvent } from 'react'
import { joinRel, parentOf, type LibraryEntry } from '@shared/library'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/time'
import { DRAG_MIME } from '@/platform/library/LibraryTree'

interface NoteListProps {
  notes: LibraryEntry[]
  folder: string
  activePath: string | null
  query: string
  onQuery: (q: string) => void
  onOpen: (path: string) => void
  onContextMenu: (e: MouseEvent, note: LibraryEntry) => void
}

export function NoteList({
  notes,
  folder,
  activePath,
  query,
  onQuery,
  onOpen,
  onContextMenu,
}: NoteListProps) {
  return (
    <ResizablePane
      as="section"
      aria-label="Notas"
      id="notes.list"
      side="left"
      label="lista de notas"
      defaultSize={288}
      min={200}
      max={520}
      className="flex flex-col border-r border-line"
    >
      <div className="flex gap-2 p-3">
        <input
          type="search"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          aria-label="Buscar notas"
          placeholder={folder ? `Buscar em ${folder.split('/').pop()}…` : 'Buscar notas…'}
          id="notes-search"
          className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 outline-hidden focus:border-ink-faint"
        />
      </div>
      <p className="px-4 pb-2 text-xs text-ink-faint">
        {folder ? `Em ${folder} e subpastas` : 'Todas as notas'} · {notes.length}
      </p>
      <ul className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
        {notes.map((n) => {
          const sub = parentOf(n.path)
          const relative = folder && sub.startsWith(folder) ? sub.slice(folder.length + 1) : sub
          return (
            <li key={n.path}>
              <button
                type="button"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ area: 'notas', path: n.path }))
                  e.dataTransfer.effectAllowed = 'move'
                }}
                onClick={() => onOpen(n.path)}
                onContextMenu={(e) => onContextMenu(e, n)}
                className={cn(
                  'relative flex w-full flex-col gap-0.5 rounded-lg border px-3 py-2 text-left',
                  n.path === activePath
                    ? 'border-line bg-surface-1'
                    : 'border-transparent hover:bg-surface-2/60',
                )}
              >
                {n.path === activePath && (
                  <span className="absolute bottom-3 left-0 top-3 w-[3px] rounded-full bg-hue" />
                )}
                <span className="truncate font-semibold">{n.title}</span>
                {n.excerpt && <span className="truncate text-xs text-ink-muted">{n.excerpt}</span>}
                <span className="flex min-w-0 items-center gap-1.5 pt-0.5 text-[11px] text-ink-faint">
                  <span className="flex-none">{relativeTime(n.mtime)}</span>
                  {relative && <span className="truncate">· {joinRel(relative)}</span>}
                  {n.tags.slice(0, 2).map((t) => (
                    <Tag key={t} name={t} size="sm" />
                  ))}
                  {n.tags.length > 2 && <span>+{n.tags.length - 2}</span>}
                </span>
              </button>
            </li>
          )
        })}
        {notes.length === 0 && (
          <li className="py-6 text-center text-xs text-ink-faint">Nenhuma nota aqui.</li>
        )}
      </ul>
    </ResizablePane>
  )
}
