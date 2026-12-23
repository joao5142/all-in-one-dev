import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LIBRARY_AREAS, type LibraryArea, type LibraryEntry } from '@shared/library'
import { api } from '@/lib/api'
import { searchContent } from '@/lib/content-search'
import { Kbd } from '@/components/ui/Kbd'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { matches } from '@/lib/search'
import { flattenFiles, useLibrary } from '@/platform/library/library-store'
import { useAllSnippets } from '@/features/code'
import { useTimer } from '@/features/focus'
import { useNav } from './nav-store'
import { useMenu } from './menu-store'
import { TOOLS, toolByArea } from './tools'

/** Áreas de texto cujo conteúdo a paleta procura (e a extensão dos arquivos). */
const CONTENT_AREAS: Array<[LibraryArea, string[]]> = [
  ['notas', ['md']],
  ['wiki', ['md']],
  ['docs', ['md']],
  ['sql', ['sql']],
  ['http', ['http']],
]

/** Conteúdo lido da biblioteca, reaproveitado por 15 s entre aberturas da paleta. */
let contentCache: { at: number; data: Array<{ area: LibraryArea; entries: LibraryEntry[] }> } | null = null

async function loadContent(): Promise<Array<{ area: LibraryArea; entries: LibraryEntry[] }>> {
  if (contentCache && Date.now() - contentCache.at < 15_000) return contentCache.data
  const data = await Promise.all(
    CONTENT_AREAS.map(async ([area, ext]) => ({
      area,
      entries: await api.library.scan(area, ext).catch(() => [] as LibraryEntry[]),
    })),
  )
  contentCache = { at: Date.now(), data }
  return data
}

interface PaletteItem {
  id: string
  group: string
  label: string
  /** Linha de baixo, menor (trecho que casou na busca do conteúdo). */
  detail?: string
  hint?: string
  color?: string
  mono?: boolean
  run: () => void
}

/** Paleta Ctrl K: leva a qualquer ferramenta, arquivo da biblioteca, snippet ou ação. */
export function CommandPalette() {
  const open = useNav((s) => s.paletteOpen)
  if (!open) return null
  return <PaletteBody />
}

function PaletteBody() {
  const setPalette = useNav((s) => s.setPalette)
  const trees = useLibrary((s) => s.trees)
  const snippets = useAllSnippets()
  const hidden = useMenu((s) => s.hidden)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [content, setContent] = useState<Array<{ area: LibraryArea; entries: LibraryEntry[] }>>([])
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    void loadContent().then((d) => alive && setContent(d))
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    // Garante que todas as áreas foram lidas para a busca de arquivos.
    for (const area of LIBRARY_AREAS)
      if (!useLibrary.getState().trees[area]) void useLibrary.getState().refresh(area)
  }, [])

  const items = useMemo<PaletteItem[]>(() => {
    const nav = useNav.getState()
    const all: PaletteItem[] = [
      ...TOOLS.map((t) => ({
        id: `tool-${t.id}`,
        group: 'Ferramentas',
        label: t.label,
        hint: hidden.includes(t.id) ? ['Fora do menu', t.shortcut].filter(Boolean).join(' · ') : t.shortcut,
        run: () => nav.go(t.id),
      })),
      ...LIBRARY_AREAS.flatMap((area) =>
        flattenFiles(trees[area]).map((f) => ({
          id: `file-${area}-${f.path}`,
          group: 'Arquivos',
          label: f.path,
          hint: toolByArea(area).label,
          run: () => nav.openFile(area, f.path),
        })),
      ),
      ...snippets.map((s) => ({
        id: `snip-${s.id}`,
        group: 'Snippets',
        label: `${s.title} · ${s.category}`,
        hint: 'Enter copia',
        run: () => void copyText(s.code, 'Snippet copiado'),
      })),
      ...[15, 25, 50].map((m) => ({
        id: `focus-${m}`,
        group: 'Ações',
        label: `Iniciar foco de ${m} min`,
        run: () => {
          useTimer.getState().start(m)
          nav.go('focus')
        },
      })),
      {
        id: 'library-root',
        group: 'Ações',
        label: 'Escolher pasta da biblioteca',
        run: () => void useLibrary.getState().chooseRoot(),
      },
    ]
    const filtered = query.trim()
      ? all.filter((i) => matches(`${i.label} ${i.group}`, query))
      : all.filter((i) => i.group !== 'Arquivos' && i.group !== 'Snippets')
    // Dentro dos arquivos: o que não apareceu pelo nome.
    const byName = new Set(filtered.filter((i) => i.group === 'Arquivos').map((i) => i.id))
    for (const h of searchContent(content, query, 12)) {
      if (byName.has(`file-${h.area}-${h.path}`)) continue
      filtered.push({
        id: `content-${h.area}-${h.path}`,
        group: 'No conteúdo',
        label: h.title,
        detail: h.snippet,
        hint: toolByArea(h.area).label,
        run: () => nav.openFile(h.area, h.path),
      })
    }
    // Limita por grupo para a lista não ficar enorme.
    const perGroup = new Map<string, number>()
    return filtered.filter((i) => {
      const n = (perGroup.get(i.group) ?? 0) + 1
      perGroup.set(i.group, n)
      return n <= 8
    })
  }, [query, trees, snippets, content, hidden])

  useEffect(() => setIndex(0), [query])
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${index}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [index])

  const runItem = (item: PaletteItem | undefined) => {
    if (!item) return
    setPalette(false)
    item.run()
  }

  let lastGroup = ''
  const rows: ReactNode[] = []
  items.forEach((item, i) => {
    if (item.group !== lastGroup) {
      lastGroup = item.group
      rows.push(
        <div key={`g-${item.group}`} className="px-3 pb-1 pt-2.5 text-xs font-semibold text-ink-muted">
          {item.group}
        </div>,
      )
    }
    rows.push(
      <button
        key={item.id}
        type="button"
        data-index={i}
        role="option"
        aria-selected={i === index}
        onMouseEnter={() => setIndex(i)}
        onClick={() => runItem(item)}
        className={cn(
          'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left',
          i === index && 'bg-surface-2',
        )}
      >
        <span className="flex min-w-0 flex-col">
          <span
            className={cn('truncate', item.mono && 'font-mono text-xs')}
            style={item.color ? { color: item.color } : undefined}
          >
            {item.label}
          </span>
          {item.detail && <span className="truncate text-xs text-ink-muted">{item.detail}</span>}
        </span>
        {item.hint && <span className="flex-none text-xs text-ink-muted">{item.hint}</span>}
      </button>,
    )
  })

  return (
    <div
      className="fixed inset-0 z-80 flex items-start justify-center bg-black/60 px-4 pt-[12vh]"
      onMouseDown={(e) => e.target === e.currentTarget && setPalette(false)}
    >
      <div
        role="dialog"
        aria-label="Paleta de comandos"
        className="w-full max-w-[620px] rounded-xl border border-line bg-surface-1 p-2 shadow-2xl"
      >
        <label className="flex items-center gap-3 border-b border-line px-3 py-2.5">
          <span className="text-ink-muted">Ir para</span>
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setIndex((i) => Math.min(items.length - 1, i + 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setIndex((i) => Math.max(0, i - 1))
              } else if (e.key === 'Enter') {
                e.preventDefault()
                runItem(items[index])
              } else if (e.key === 'Escape') {
                setPalette(false)
              }
            }}
            aria-label="Buscar"
            placeholder="ferramenta, arquivo, snippet ou texto dentro deles…"
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-hidden placeholder:text-ink-faint"
          />
          <Kbd>Esc</Kbd>
        </label>
        <div ref={listRef} role="listbox" className="max-h-[56vh] overflow-y-auto py-1">
          {rows.length ? rows : <p className="px-3 py-6 text-center text-ink-muted">Nada encontrado.</p>}
        </div>
      </div>
    </div>
  )
}
