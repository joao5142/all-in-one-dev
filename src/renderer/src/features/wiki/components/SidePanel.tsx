import { useMemo } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { parentOf, type LibraryEntry } from '@shared/library'
import { cn } from '@/lib/cn'
import { backlinkSnippet, outlineOf } from '@/lib/wiki-markdown'
import { useWiki } from '../wiki-store'
import { snippetOf, titleOf } from '../wiki-search'

export function SidePanel({
  path,
  source,
  entries,
  saved,
}: {
  path: string
  source: string
  entries: LibraryEntry[]
  saved: boolean
}) {
  const outline = useMemo(() => outlineOf(source), [source])
  const name = titleOf(path)
  const backlinks = useMemo(
    () =>
      entries
        .filter((e) => e.path !== path)
        .map((e) => ({ path: e.path, snippet: backlinkSnippet(e.text, name) }))
        .filter((b): b is { path: string; snippet: string } => b.snippet !== null),
    [entries, path, name],
  )
  const words = useMemo(() => source.split(/\s+/).filter(Boolean).length, [source])
  const top = Math.min(...outline.map((o) => o.level), 6)

  return (
    <ResizablePane
      as="aside"
      id="wiki.side"
      side="right"
      label="índice e citações"
      defaultSize={240}
      min={180}
      max={460}
      outerClassName="hidden xl:block"
      className="flex flex-col gap-1.5 overflow-y-auto border-l border-line px-4 py-5 text-[13px]"
    >
      {outline.length > 0 && (
        <>
          <h2 className="text-xs font-semibold text-ink-faint">Nesta nota</h2>
          {outline.map((o, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                useWiki.getState().setMode('read')
                requestAnimationFrame(() =>
                  document.getElementById(`wiki-h-${i}`)?.scrollIntoView({ block: 'start' }),
                )
              }}
              className="truncate text-left text-ink-muted hover:text-hue"
              style={{ paddingLeft: (o.level - top) * 12 }}
              title={o.text}
            >
              {o.text}
            </button>
          ))}
        </>
      )}
      <h2 className={cn('text-xs font-semibold text-ink-faint', outline.length > 0 && 'pt-4')}>
        Citada em · {backlinks.length}
      </h2>
      {backlinks.length === 0 && <p className="text-xs text-ink-faint">Nenhuma nota aponta para esta.</p>}
      {backlinks.map((b) => (
        <button
          key={b.path}
          type="button"
          onClick={() => void useWiki.getState().open(b.path)}
          className="rounded-lg border border-line bg-surface-1 px-2.5 py-2 text-left hover:border-ink-faint"
        >
          <div className="truncate font-semibold">{titleOf(b.path)}</div>
          <div className="line-clamp-2 text-xs text-ink-muted">{b.snippet}</div>
        </button>
      ))}
      <span className="flex-1" />
      <div className="flex items-center gap-1.5 pt-4 text-xs text-ink-faint">
        <span className={cn('h-1.5 w-1.5 rounded-full', saved ? 'bg-ok' : 'bg-warn')} />
        {saved ? 'Salvo' : 'Salvando…'} · {words} palavras
      </div>
    </ResizablePane>
  )
}

export function SearchResults({ results, query }: { results: LibraryEntry[]; query: string }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2 pb-3">
      <div className="px-2 py-1 text-xs text-ink-faint">
        {results.length} {results.length === 1 ? 'nota' : 'notas'} com “{query.trim()}”
      </div>
      {results.map((r) => (
        <button
          key={r.path}
          type="button"
          onClick={() => void useWiki.getState().open(r.path)}
          className="rounded-lg px-2.5 py-1.5 text-left hover:bg-surface-2/60"
        >
          <div className="truncate font-semibold">{titleOf(r.path)}</div>
          <div className="truncate text-xs text-ink-faint">{parentOf(r.path)}</div>
          <div className="line-clamp-2 text-xs text-ink-muted">{snippetOf(r.text, query)}</div>
        </button>
      ))}
    </div>
  )
}
