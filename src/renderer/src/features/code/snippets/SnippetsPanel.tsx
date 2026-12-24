import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import {
  Braces,
  Check,
  Cloud,
  Container,
  Copy,
  Database,
  GitBranch,
  Keyboard,
  Package,
  Palette,
  Pencil,
  Plus,
  Regex,
  SquareTerminal,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { matches } from '@/lib/search'
import { toast } from '@/lib/toast'
import {
  TYPE_LABEL,
  categoriesOf,
  isTypeName,
  snippetHtml,
  snippetType,
  type SnippetType,
} from './snippet-type'
import { useAllSnippets, useSnippets, type Snippet } from './snippets-store'

const ICON: Record<SnippetType, LucideIcon> = {
  git: GitBranch,
  docker: Container,
  sql: Database,
  aws: Cloud,
  node: Package,
  shell: SquareTerminal,
  regex: Regex,
  css: Palette,
  keys: Keyboard,
  code: Braces,
}
const MIN_COLUMN = 320
const GAP = 14
/** Acima disto o cartão mostra só o começo, com um botão para ver o resto. */
const MAX_LINES = 14

/** Quantas colunas cabem na largura do elemento. */
function useColumns(ref: RefObject<HTMLElement | null>): number {
  const [columns, setColumns] = useState(3)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      // Com a aba escondida a largura é zero: fica como estava.
      if (el.clientWidth) setColumns(Math.max(1, Math.floor((el.clientWidth + GAP) / (MIN_COLUMN + GAP))))
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref])
  return columns
}

export function SnippetsPanel() {
  const all = useAllSnippets()
  const hidden = useSnippets((s) => s.hiddenBuiltins.length)
  const [query, setQuery] = useState('')
  /** Filtro: "tipo:git" ou "categoria:coopanest". */
  const [filter, setFilter] = useState<string | null>(null)
  const [editing, setEditing] = useState<Snippet | 'new' | null>(null)
  const grid = useRef<HTMLDivElement>(null)
  const columns = useColumns(grid)

  const items = useMemo(() => all.map((s) => ({ ...s, ...snippetType(s), cats: categoriesOf(s) })), [all])
  const count = (test: (s: (typeof items)[number]) => boolean) => items.filter(test).length
  const types = (Object.keys(TYPE_LABEL) as SnippetType[])
    .map((type) => ({ type, total: count((s) => s.type === type) }))
    .filter((t) => t.total)
  const categories = [...new Set(items.flatMap((s) => s.cats))]
    .filter((c) => !isTypeName(c))
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
  // O último de um tipo pode ter sido excluído: o filtro não fica preso em nada.
  const current =
    filter &&
    (types.some((t) => filter === `tipo:${t.type}`) || categories.some((c) => filter === `categoria:${c}`))
      ? filter
      : null
  const visible = items.filter(
    (s) =>
      (!current || current === `tipo:${s.type}` || s.cats.some((c) => current === `categoria:${c}`)) &&
      (!query || matches(`${s.title} ${s.desc ?? ''} ${s.code} ${s.category} ${TYPE_LABEL[s.type]}`, query)),
  )

  // Cada cartão vai para a coluna mais curta: sem buracos entre alturas diferentes.
  const layout = Array.from({ length: columns }, () => ({ height: 0, items: [] as typeof visible }))
  for (const s of visible) {
    const column = layout.reduce((a, b) => (b.height < a.height ? b : a))
    column.items.push(s)
    column.height += Math.min(s.code.split('\n').length, MAX_LINES) * 20 + (s.desc ? 122 : 92)
  }

  const pill = (id: string | null, label: string, total: number, type?: SnippetType) => (
    <button
      key={id ?? 'todos'}
      type="button"
      aria-pressed={current === id}
      onClick={() => setFilter(id)}
      style={
        current === id && type
          ? { borderColor: 'color-mix(in srgb, var(--snip) 45%, transparent)' }
          : undefined
      }
      className={cn(
        'flex h-[30px] items-center gap-1.5 rounded-full border px-3 text-xs',
        type && `snip snip-${type}`,
        current === id
          ? cn('font-semibold text-ink', type ? 'snip-head' : 'border-ink-faint/50 bg-surface-3')
          : 'border-line text-ink-muted hover:bg-surface-2/60 hover:text-ink',
      )}
    >
      {type && <span className="h-2 w-2 rounded-full bg-[var(--snip)]" />}
      {label}
      <span className="font-normal text-ink-muted">{total}</span>
    </button>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar snippets"
          placeholder="Buscar comando, regex, atalho…"
          className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface-1 px-3 outline-hidden focus:border-ink-faint"
        />
        <Button variant="primary" icon={<Plus size={14} />} onClick={() => setEditing('new')}>
          Novo snippet
        </Button>
        {hidden > 0 && (
          <Button variant="ghost" onClick={() => useSnippets.getState().restoreBuiltins()}>
            Restaurar {hidden} ocultos
          </Button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {pill(null, 'Todos', items.length)}
        {types.map((t) => pill(`tipo:${t.type}`, TYPE_LABEL[t.type], t.total, t.type))}
        {categories.length > 0 && <span aria-hidden="true" className="mx-1 h-4 w-px bg-line" />}
        {categories.map((c) =>
          pill(
            `categoria:${c}`,
            c,
            count((s) => s.cats.includes(c)),
          ),
        )}
      </div>
      <div ref={grid} className="flex items-start" style={{ gap: GAP }}>
        {visible.length === 0 && (
          <p className="py-8 text-[13px] text-ink-muted">
            {query ? `Nenhum snippet com “${query.trim()}”.` : 'Nenhum snippet ainda.'}
          </p>
        )}
        {visible.length > 0 &&
          layout.map((column, i) => (
            <div key={i} className="flex min-w-0 flex-1 flex-col" style={{ gap: GAP }}>
              {column.items.map((s) => (
                <SnippetCard
                  key={s.id}
                  snippet={s}
                  type={s.type}
                  lang={s.lang}
                  onEdit={() => setEditing(s)}
                />
              ))}
            </div>
          ))}
      </div>
      {editing && (
        <SnippetEditor snippet={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

/** Tira o snippet da lista, com um Desfazer. */
function removeSnippet(s: Snippet) {
  const { custom, remove } = useSnippets.getState()
  const at = custom.findIndex((c) => c.id === s.id)
  remove(s.id)
  toast.action(`"${s.title}" ${s.custom ? 'excluído' : 'ocultado'}`, 'Desfazer', () => {
    // Volta só este, no lugar dele: o que mudou depois fica.
    if (!s.custom)
      return useSnippets.setState({
        hiddenBuiltins: useSnippets.getState().hiddenBuiltins.filter((id) => id !== s.id),
      })
    const now = useSnippets.getState().custom
    if (at >= 0 && !now.some((c) => c.id === s.id))
      useSnippets.setState({ custom: [...now.slice(0, at), custom[at]!, ...now.slice(at)] })
  })
}

function SnippetCard({
  snippet: s,
  type,
  lang,
  onEdit,
}: {
  snippet: Snippet
  type: SnippetType
  lang: string
  onEdit: () => void
}) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1400)
    return () => clearTimeout(timer)
  }, [copied])
  const Icon = ICON[type]
  const lines = s.code.split('\n')
  const long = lines.length > MAX_LINES + 2
  const code = long && !open ? lines.slice(0, MAX_LINES).join('\n') : s.code
  const html = useMemo(() => snippetHtml(code, lang), [code, lang])
  const copy = async () => {
    await copyText(s.code, 'Snippet copiado')
    setCopied(true)
  }
  return (
    <article className={`snip snip-${type} group overflow-hidden rounded-xl border border-line bg-surface-1`}>
      <header className="snip-head flex items-center gap-2.5 py-2.5 pl-3 pr-2">
        <span
          aria-hidden="true"
          title={TYPE_LABEL[type]}
          className="flex h-[30px] w-[30px] flex-none items-center justify-center rounded-lg bg-surface-1/70 text-[var(--snip)]"
        >
          <Icon size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold leading-5">{s.title}</h3>
          <span className="block truncate text-xs text-ink-muted">
            {categoriesOf(s).join(' · ')}
            {s.custom && ' · seu'}
          </span>
        </div>
        {/* Só ao passar o mouse ou pelo teclado: o cartão é para copiar. */}
        <span className="flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          {s.custom && (
            <IconButton label="Editar" onClick={onEdit}>
              <Pencil size={14} />
            </IconButton>
          )}
          <IconButton label={s.custom ? 'Excluir' : 'Ocultar'} onClick={() => removeSnippet(s)}>
            <Trash2 size={14} />
          </IconButton>
        </span>
        <IconButton label="Copiar" onClick={() => void copy()}>
          {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
        </IconButton>
      </header>
      <pre
        className={`code-hl snip-lang-${lang} overflow-x-auto px-3.5 py-3 font-mono text-xs leading-5 text-ink`}
        // Destaque gerado pelo langkit (texto escapado, só spans com classes).
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="mx-2 mb-2 h-7 rounded-md px-1.5 text-xs font-medium text-ink-muted hover:bg-surface-2 hover:text-ink"
        >
          {open ? 'Mostrar menos' : `Mostrar as ${lines.length} linhas`}
        </button>
      )}
      {s.desc && <p className="px-3.5 pb-3.5 text-xs leading-[18px] text-ink-muted">{s.desc}</p>}
    </article>
  )
}

function SnippetEditor({ snippet, onClose }: { snippet: Snippet | null; onClose: () => void }) {
  const [form, setForm] = useState({
    title: snippet?.title ?? '',
    category: snippet?.category ?? 'meus',
    code: snippet?.code ?? '',
    desc: snippet?.desc ?? '',
  })
  const save = () => {
    if (!form.title.trim() || !form.code.trim()) return
    if (snippet) useSnippets.getState().update(snippet.id, form)
    else useSnippets.getState().add(form)
    onClose()
  }
  const field = 'h-9 rounded-lg border border-line bg-bg px-3 outline-hidden focus:border-ink-faint'
  return (
    <Modal
      title={snippet ? 'Editar snippet' : 'Novo snippet'}
      onClose={onClose}
      width="max-w-lg"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={save}>
            Salvar
          </Button>
        </>
      }
    >
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        Título
        <input
          className={field}
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        Categoria
        <input
          className={field}
          value={form.category}
          onChange={(e) => setForm({ ...form, category: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        Código
        <textarea
          rows={6}
          className="rounded-lg border border-line bg-bg p-3 font-mono text-xs text-ink outline-hidden focus:border-ink-faint"
          value={form.code}
          onChange={(e) => setForm({ ...form, code: e.target.value })}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-ink-muted">
        Descrição
        <input
          className={field}
          value={form.desc}
          onChange={(e) => setForm({ ...form, desc: e.target.value })}
        />
      </label>
    </Modal>
  )
}
