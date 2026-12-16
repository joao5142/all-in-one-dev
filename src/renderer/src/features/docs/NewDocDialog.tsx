import { useEffect, useMemo, useState } from 'react'
import { Lightbulb, Search } from 'lucide-react'
import { DOC_CATEGORIES, type DocCategory } from '@shared/doc-types'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/lib/cn'
import { DOC_TYPES, loadGuides, type DocGuide, type DocTypeInfo } from './doc-types'
import { TypeBadge } from './parts'

export interface NewDocInput {
  type: string
  title: string
  folder: string
  author: string
}

interface NewDocDialogProps {
  /** Pastas que já existem em Docs/ ("" é a raiz). */
  folders: string[]
  /** Modelos do usuário (Docs/Modelos). */
  customTypes: DocTypeInfo[]
  defaultFolder: string
  defaultAuthor: string
  onCreate: (input: NewDocInput) => void
  onClose: () => void
}

const BLANK: DocTypeInfo = {
  id: '',
  label: 'DOC',
  name: 'Documento em branco',
  category: 'custom',
  bg: '',
  text: '#334155',
  accent: '#94a3b8',
}

const INPUT =
  'h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-hidden focus:border-ink-faint'

/** Novo documento: escolhe o tipo vendo para que ele serve, depois título, pasta e autor. */
export function NewDocDialog({
  folders,
  customTypes,
  defaultFolder,
  defaultAuthor,
  onCreate,
  onClose,
}: NewDocDialogProps) {
  const [query, setQuery] = useState('')
  const [type, setType] = useState('ADR')
  const [title, setTitle] = useState('')
  const [folder, setFolder] = useState(defaultFolder)
  const [author, setAuthor] = useState(defaultAuthor)
  const [guides, setGuides] = useState<Record<string, DocGuide>>({})

  useEffect(() => {
    void loadGuides().then(setGuides)
  }, [])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const all: DocTypeInfo[] = [...DOC_TYPES, ...customTypes, BLANK]
    const match = (t: DocTypeInfo) =>
      !q ||
      `${t.label} ${t.name} ${guides[t.id]?.description ?? ''} ${guides[t.id]?.tagline ?? ''}`
        .toLowerCase()
        .includes(q)
    return (Object.keys(DOC_CATEGORIES) as DocCategory[])
      .map((c) => ({
        id: c,
        label: DOC_CATEGORIES[c],
        types: all.filter((t) => t.category === c && match(t)),
      }))
      .filter((g) => g.types.length > 0)
  }, [query, customTypes, guides])

  const all: DocTypeInfo[] = [...DOC_TYPES, ...customTypes, BLANK]
  const selected = all.find((t) => t.id === type) ?? BLANK
  const guide = guides[type]
  const ready = title.trim().length > 0

  return (
    <Modal
      title="Novo documento"
      onClose={onClose}
      width="max-w-[920px]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!ready}
            onClick={() =>
              onCreate({ type, title: title.trim(), folder: folder.trim(), author: author.trim() })
            }
          >
            Criar {selected.label === 'DOC' ? 'documento' : selected.label}
          </Button>
        </>
      }
    >
      <form
        className="flex gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) onCreate({ type, title: title.trim(), folder: folder.trim(), author: author.trim() })
        }}
      >
        <div className="flex w-[330px] flex-none flex-col gap-2">
          <label className="relative block">
            <span className="sr-only">Buscar tipo de documento</span>
            <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar tipo (ADR, incidente, plano…)"
              className={cn(INPUT, 'pl-8')}
            />
          </label>
          <div
            role="listbox"
            aria-label="Tipo de documento"
            className="flex h-[400px] flex-col gap-0.5 overflow-y-auto pr-1"
          >
            {groups.map((g) => (
              <div key={g.id} className="flex flex-col gap-0.5">
                <div className="px-1 pb-0.5 pt-2 text-xs font-semibold text-ink-faint">{g.label}</div>
                {g.types.map((t) => (
                  <button
                    key={t.id || 'blank'}
                    type="button"
                    role="option"
                    aria-selected={t.id === type}
                    onClick={() => setType(t.id)}
                    className={cn(
                      'flex items-center gap-2 rounded-lg px-2 py-1.5 text-left',
                      t.id === type ? 'bg-hue/10' : 'hover:bg-surface-2/60',
                    )}
                  >
                    <TypeBadge type={t.id} className="min-w-[46px]" />
                    <span className={cn('min-w-0 flex-1 truncate', t.id === type && 'font-semibold')}>
                      {t.name}
                    </span>
                  </button>
                ))}
              </div>
            ))}
            {groups.length === 0 && <p className="p-2 text-ink-muted">Nenhum tipo com “{query.trim()}”.</p>}
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex h-[250px] flex-col gap-2 overflow-y-auto rounded-xl border border-line bg-bg p-4">
            <div className="flex items-center gap-2">
              <TypeBadge type={selected.id} />
              <h3 className="font-semibold">{selected.name}</h3>
            </div>
            {guide ? (
              <>
                <p className="text-ink-muted">{guide.whatIs || guide.tagline}</p>
                <GuideList title="Use quando" items={guide.whenToUse} />
                <GuideList title="Não use quando" items={guide.whenNotToUse} />
                {guide.tip && (
                  <p className="flex gap-2 rounded-lg bg-hue/10 p-2.5 text-xs">
                    <Lightbulb size={14} className="mt-0.5 flex-none text-hue" />
                    <span>{guide.tip}</span>
                  </p>
                )}
                {guide.reference && <p className="text-xs text-ink-faint">Referência: {guide.reference}</p>}
              </>
            ) : selected.custom ? (
              <p className="text-ink-muted">
                Modelo seu, do arquivo <code>Docs/Modelos/{selected.name}.md</code>. No modelo, use{' '}
                <code>{'{{title}}'}</code>, <code>{'{{author}}'}</code> e <code>{'{{date}}'}</code>.
              </p>
            ) : (
              <p className="text-ink-muted">Começa só com o título. Sem estrutura para conferir.</p>
            )}
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted">
            Título
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex.: Fila SQS para o processador de documentos"
              className={INPUT}
            />
          </label>
          <div className="flex gap-3">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-ink-muted">
              Pasta (escolha ou digite uma nova)
              <input
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                list="docs-folders"
                placeholder="Sem pasta"
                className={INPUT}
              />
              <datalist id="docs-folders">
                {folders.filter(Boolean).map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </label>
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-ink-muted">
              Autor
              <input
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder="Seu nome"
                className={INPUT}
              />
            </label>
          </div>
          {/* Enter no formulário cria o documento. */}
          <button type="submit" hidden />
        </div>
      </form>
    </Modal>
  )
}

function GuideList({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div className="text-xs">
      <div className="font-semibold text-ink-muted">{title}</div>
      <ul className="list-disc pl-4 text-ink-muted">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
    </div>
  )
}
