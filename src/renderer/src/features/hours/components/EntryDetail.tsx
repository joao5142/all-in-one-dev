import { useEffect, useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { Copy, Trash2, X } from 'lucide-react'
import {
  AUTHOR_LABEL,
  formatDuration,
  KIND_LABEL,
  tracksHours,
  type EntryInput,
  type EntryKind,
  type HoursEntry,
  type HoursProject,
} from '@shared/hours'
import { Button, IconButton } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { renderMarkdown } from '@/lib/markdown'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/time'
import { useHours } from '../hours-store'
import { readDuration } from '../hours-ui'
import { CommitInput, FIELD } from './CommitInput'

interface EntryDetailProps {
  project: HoursProject
  entry: HoursEntry
}

const LABEL = 'flex flex-col gap-1 text-xs text-ink-muted'
const AREA =
  'w-full resize-y rounded-lg border border-line bg-bg px-2.5 py-2 text-ink placeholder:text-ink-faint'

/** Painel do lançamento selecionado. Cada campo grava ao sair dele. */
export function EntryDetail({ project, entry }: EntryDetailProps) {
  const updateEntry = useHours((s) => s.updateEntry)
  const addEntry = useHours((s) => s.addEntry)
  const removeEntry = useHours((s) => s.removeEntry)
  const select = useHours((s) => s.select)
  const [preview, setPreview] = useState(false)
  const save = (input: EntryInput) => void updateEntry(entry.id, input)

  return (
    <ResizablePane
      as="aside"
      id="hours.detail"
      side="right"
      label="detalhe do lançamento"
      defaultSize={340}
      min={280}
      max={640}
      className="flex flex-col gap-3 overflow-y-auto border-l border-line bg-surface-1 p-4"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-ink-muted">Lançamento</h3>
        <IconButton label="Fechar detalhe" onClick={() => select(null)}>
          <X size={14} />
        </IconButton>
      </div>

      <label className={LABEL}>
        O que foi feito
        <CommitArea
          value={entry.title}
          rows={3}
          className="text-sm font-semibold leading-snug"
          onCommit={(title) => save({ title })}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className={LABEL}>
          Data
          <CommitInput type="date" value={entry.date} onCommit={(date) => date && save({ date })} />
        </label>
        <label className={LABEL}>
          Até (períodos)
          <CommitInput
            type="date"
            value={entry.endDate ?? ''}
            min={entry.date}
            onCommit={(endDate) => save({ endDate: endDate || null })}
          />
        </label>
        <label className={LABEL}>
          Tipo
          <select
            value={entry.kind}
            onChange={(e) => save({ kind: e.target.value as EntryKind })}
            className={cn(FIELD, 'w-full')}
          >
            {(Object.keys(KIND_LABEL) as EntryKind[]).map((k) => (
              <option key={k} value={k}>
                {KIND_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
        {tracksHours(project) && entry.kind === 'work' && (
          <label className={LABEL}>
            Horas
            <CommitInput
              value={formatDuration(entry.minutes)}
              placeholder="8:00"
              className="font-mono"
              onCommit={(text) => {
                const minutes = readDuration(text)
                if (minutes !== undefined) save({ minutes })
              }}
            />
          </label>
        )}
      </div>

      <div className={LABEL}>
        <div className="flex items-center justify-between">
          <label htmlFor="entry-details">Descrição detalhada (Markdown)</label>
          <button type="button" className="text-ink-muted underline" onClick={() => setPreview(!preview)}>
            {preview ? 'Editar' : 'Prévia'}
          </button>
        </div>
        {preview ? (
          <div
            className="report-md min-h-[180px] rounded-lg border border-line bg-bg px-2.5 py-2 text-[13px] leading-relaxed text-ink"
            dangerouslySetInnerHTML={{
              __html: entry.details ? renderMarkdown(entry.details) : '<p>Sem descrição.</p>',
            }}
          />
        ) : (
          <CommitArea
            id="entry-details"
            value={entry.details}
            rows={11}
            placeholder="Um parágrafo ou item por coisa feita."
            className="text-[13px] leading-relaxed"
            onCommit={(details) => save({ details })}
          />
        )}
      </div>

      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={entry.detailsInPdf}
          onChange={(e) => save({ detailsInPdf: e.target.checked })}
          className="accent-(--tool)"
        />
        Incluir a descrição detalhada no PDF
      </label>

      <p className="text-xs text-ink-faint">
        Lançado por {AUTHOR_LABEL[entry.origin].toLowerCase()} · alterado{' '}
        {relativeTime(Date.parse(entry.updatedAt))}
        {entry.lastEditor !== entry.origin && ` por ${AUTHOR_LABEL[entry.lastEditor].toLowerCase()}`}
      </p>

      <div className="mt-auto flex gap-2 pt-2">
        <Button
          icon={<Copy size={14} />}
          onClick={async () => {
            const copy = await addEntry({
              date: entry.date,
              kind: entry.kind,
              title: entry.title,
              details: entry.details,
              minutes: entry.minutes,
              detailsInPdf: entry.detailsInPdf,
            })
            if (copy) select(copy.id)
          }}
        >
          Duplicar
        </Button>
        <Button
          variant="danger"
          icon={<Trash2 size={14} />}
          onClick={async () => {
            const ok = await confirm({
              title: 'Excluir este lançamento?',
              message: entry.title,
              confirmLabel: 'Excluir',
              danger: true,
            })
            if (ok) await removeEntry(entry.id)
          }}
        >
          Excluir
        </Button>
      </div>
    </ResizablePane>
  )
}

interface CommitAreaProps {
  id?: string
  value: string
  rows: number
  placeholder?: string
  className?: string
  onCommit: (value: string) => void
}

/** Igual ao `CommitInput`, para textos longos: grava ao sair do campo. */
function CommitArea({ value, onCommit, className, ...rest }: CommitAreaProps) {
  const [draft, setDraft] = useState(value)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  return (
    <textarea
      {...rest}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        setEditing(false)
        if (draft !== value) onCommit(draft)
      }}
      className={cn(AREA, className)}
    />
  )
}
