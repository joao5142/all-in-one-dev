import { useState } from 'react'
import { guessTextLanguage } from '@/components/editor/languages'
import { highlightCode } from '@/lib/langkit/langkit'
import { Copy, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { matches } from '@/lib/search'
import { useAllSnippets, useSnippets, type Snippet } from '../stores/snippets-store'

export function SnippetsPanel() {
  const all = useAllSnippets()
  const hidden = useSnippets((s) => s.hiddenBuiltins.length)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string | null>(null)
  const [editing, setEditing] = useState<Snippet | 'new' | null>(null)
  const categories = [...new Set(all.map((s) => s.category))].sort()
  const visible = all.filter(
    (s) =>
      (!category || s.category === category) &&
      (!query || matches(`${s.title} ${s.desc ?? ''} ${s.code} ${s.category}`, query)),
  )

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Buscar snippets"
          placeholder="Buscar comando, regex, atalho…"
          className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 outline-hidden focus:border-ink-faint"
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
      <div className="flex flex-wrap gap-1.5 text-xs">
        {[null, ...categories].map((c) => (
          <button
            key={c ?? 'all'}
            type="button"
            onClick={() => setCategory(c)}
            className={cn(
              'rounded-full px-2.5 py-1',
              category === c ? 'bg-surface-3 text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            {c ?? 'todos'}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
        {visible.map((s) => (
          <article
            key={s.id}
            className="group flex flex-col gap-2 rounded-xl border border-line bg-surface-1 p-3"
          >
            <header className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold">{s.title}</h3>
                <span className="text-xs text-ink-muted">
                  {s.category}
                  {s.custom && ' · seu'}
                </span>
              </div>
              <IconButton label="Copiar" onClick={() => void copyText(s.code, 'Snippet copiado')}>
                <Copy size={14} />
              </IconButton>
              {s.custom && (
                <IconButton label="Editar" onClick={() => setEditing(s)}>
                  <Pencil size={14} />
                </IconButton>
              )}
              <IconButton
                label={s.custom ? 'Excluir' : 'Ocultar'}
                onClick={() => useSnippets.getState().remove(s.id)}
              >
                <Trash2 size={14} />
              </IconButton>
            </header>
            <pre
              className="code-hl overflow-x-auto rounded-lg bg-bg p-2.5 font-mono text-xs leading-relaxed text-ink"
              // Destaque gerado pelo langkit (texto escapado, só spans com classes).
              dangerouslySetInnerHTML={{ __html: highlightCode(s.code, snippetLanguage(s)) }}
            />
            {s.desc && <p className="text-xs text-ink-muted">{s.desc}</p>}
          </article>
        ))}
      </div>
      {editing && (
        <SnippetEditor snippet={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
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

/** Linguagem de um snippet: pela categoria (sql, css, json…) ou pelo conteúdo; comandos viram "shell". */
function snippetLanguage(s: Snippet): string {
  const cat = s.category.toLowerCase()
  for (const lang of ['sql', 'css', 'json', 'yaml', 'html', 'xml']) if (cat.includes(lang)) return lang
  if (cat.includes('regex')) return 'text'
  const guess = guessTextLanguage(s.code, 1)
  return guess === 'text' ? 'shell' : guess
}
