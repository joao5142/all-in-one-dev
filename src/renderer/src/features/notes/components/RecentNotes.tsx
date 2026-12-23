import type { MouseEvent } from 'react'
import { Folder } from 'lucide-react'
import { parentOf, type LibraryEntry } from '@shared/library'
import { cn } from '@/lib/cn'
import { noteDate } from '../notes-logic'

/** Todas as notas numa lista só, da mudada por último para a mais antiga. */
export function RecentNotes({
  notes,
  activePath,
  onOpen,
  onContextMenu,
}: {
  notes: LibraryEntry[]
  activePath: string | null
  onOpen: (path: string) => void
  onContextMenu: (e: MouseEvent, note: LibraryEntry) => void
}) {
  return (
    <ul aria-label="Notas recentes" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
      {notes.map((n) => {
        const active = n.path === activePath
        const folder = parentOf(n.path)
        return (
          <li key={n.path}>
            <button
              type="button"
              aria-current={active ? 'true' : undefined}
              onClick={() => onOpen(n.path)}
              onContextMenu={(e) => onContextMenu(e, n)}
              className={cn(
                'flex w-full flex-col rounded-lg px-3 py-2 text-left text-[13px] leading-snug',
                active ? 'bg-hue/12' : 'hover:bg-surface-2/60',
              )}
            >
              <span className="flex w-full items-baseline gap-2">
                <span className={cn('min-w-0 flex-1 truncate', active && 'font-semibold')}>{n.title}</span>
                <span className="flex-none text-xs text-ink-muted">{noteDate(n.mtime)}</span>
              </span>
              {n.excerpt && <span className="w-full truncate text-xs text-ink-muted">{n.excerpt}</span>}
              {folder && (
                <span className="flex w-full items-center gap-1 text-xs text-ink-muted">
                  <Folder size={11} className="flex-none" />
                  <span className="truncate">{folder.split('/').join(' / ')}</span>
                </span>
              )}
            </button>
          </li>
        )
      })}
      {notes.length === 0 && (
        <li className="px-3 py-6 text-[13px] text-ink-muted">Nenhuma nota encontrada.</li>
      )}
    </ul>
  )
}
