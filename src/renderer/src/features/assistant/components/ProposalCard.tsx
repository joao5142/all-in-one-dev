import type { CSSProperties, ReactNode } from 'react'
import {
  Braces,
  Check,
  CalendarClock,
  FileText,
  FolderInput,
  Loader2,
  NotebookPen,
  Pencil,
  Timer,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import type { ProposalPreview } from '@shared/assistant'
import { Button } from '@/components/ui/Button'
import type { ProposalCardState } from '@/lib/chat'
import { cn } from '@/lib/cn'
import { useAssistant } from '../assistant-store'
import { openLabel, openTarget } from '../proposal-actions'

/** Ícone e cor (a da ferramenta onde a mudança acontece). */
function look(card: ProposalCardState): { icon: LucideIcon; hue: string } {
  if (card.danger) return { icon: Trash2, hue: 'danger' }
  const p = card.preview
  if (p.type === 'hours') return { icon: CalendarClock, hue: 'hours' }
  if (p.type === 'snippet') return { icon: Braces, hue: 'code' }
  if (p.type === 'task') return { icon: Timer, hue: 'focus' }
  if (card.open?.type === 'proposals') return { icon: FileText, hue: 'proposals' }
  if (card.title.startsWith('Mover') || card.title.startsWith('Renomear'))
    return { icon: FolderInput, hue: 'notes' }
  if (p.type === 'diff') return { icon: Pencil, hue: 'docs' }
  return { icon: NotebookPen, hue: 'notes' }
}

const PRIORITY: Record<string, { label: string; color: string }> = {
  alta: { label: 'Alta', color: 'rgb(var(--danger))' },
  media: { label: 'Média', color: 'rgb(var(--warn))' },
  baixa: { label: 'Baixa', color: 'rgb(var(--ink-muted))' },
}

function Preview({ preview }: { preview: ProposalPreview }): ReactNode {
  switch (preview.type) {
    case 'text':
      return (
        <div className="flex flex-col gap-1.5 px-4 py-3">
          <div className="truncate text-xs text-ink-faint" title={preview.path}>
            {preview.path.split('/').join(' / ')}
          </div>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-bg px-3 py-2.5 font-mono text-xs leading-relaxed text-ink-muted [overflow-wrap:anywhere]">
            {preview.content}
            {preview.moreLines > 0 && (
              <span className="text-ink-faint">{`\n… mais ${preview.moreLines} ${preview.moreLines === 1 ? 'linha' : 'linhas'}`}</span>
            )}
          </pre>
        </div>
      )
    case 'diff':
      return (
        <div className="px-4 py-3">
          <div className="max-h-72 overflow-auto rounded-lg bg-bg py-2 font-mono text-xs leading-relaxed">
            {preview.lines.map((l, i) => (
              <div
                key={i}
                className={cn(
                  'whitespace-pre-wrap px-3 [overflow-wrap:anywhere]',
                  l.op === '-' && 'bg-danger/10 text-danger',
                  l.op === '+' && 'bg-ok/10 text-ok',
                  l.op === ' ' && 'text-ink-muted',
                  l.op === '…' && 'text-ink-faint',
                )}
              >
                <span className="inline-block w-4 select-none">
                  {l.op === ' ' ? '' : l.op === '…' ? '' : l.op}
                </span>
                {l.op === '…' ? l.text || '…' : l.text || ' '}
              </div>
            ))}
          </div>
        </div>
      )
    case 'list':
      return (
        <ul>
          {preview.items.map((item, i) => (
            <li
              key={i}
              className="flex min-w-0 items-baseline gap-3 border-t border-line px-4 py-2 first:border-t-0"
            >
              <span className="min-w-0 truncate" title={item.label}>
                {item.label}
              </span>
              <span className="flex-1" />
              {item.detail && <span className="flex-none text-xs text-ink-faint">{item.detail}</span>}
            </li>
          ))}
        </ul>
      )
    case 'hours':
      return (
        <ul>
          {preview.rows.map((r, i) => (
            <li
              key={i}
              className="grid grid-cols-[88px_52px_1fr] gap-3 border-t border-line px-4 py-2 first:border-t-0"
            >
              <span className="font-medium">{r.data}</span>
              <span className="font-mono text-ink-muted">{r.horas ?? (r.tipo ? '' : '—')}</span>
              <span className="min-w-0">
                <span className="font-medium">
                  {r.tipo ? `${r.tipo} · ` : ''}
                  {r.titulo}
                </span>
                {r.descricao && (
                  <span className="mt-0.5 block whitespace-pre-line text-xs text-ink-muted [overflow-wrap:anywhere]">
                    {r.descricao}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )
    case 'snippet':
      return (
        <div className="flex flex-col gap-2 px-4 py-3">
          <div className="flex gap-6">
            <div className="min-w-0">
              <div className="text-xs text-ink-faint">Título</div>
              <div className="truncate">{preview.title}</div>
            </div>
            <div>
              <div className="text-xs text-ink-faint">Categoria</div>
              <div>{preview.category}</div>
            </div>
          </div>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-bg px-3 py-2.5 font-mono text-xs [overflow-wrap:anywhere]">
            {preview.code}
          </pre>
          {preview.desc && <div className="text-xs text-ink-muted">{preview.desc}</div>}
        </div>
      )
    case 'task': {
      const prio = PRIORITY[preview.priority] ?? PRIORITY.media!
      return (
        <div className="flex flex-wrap items-center gap-2.5 px-4 py-3">
          <span className="h-4 w-4 flex-none rounded border border-line" />
          <span className="min-w-0">{preview.text}</span>
          {preview.tags.map((t) => (
            <span key={t} className="rounded-full bg-surface-2 px-2 py-px text-xs text-ink-muted">
              #{t}
            </span>
          ))}
          <span className="flex-1" />
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: prio.color }} />
            {prio.label}
          </span>
        </div>
      )
    }
  }
}

/**
 * Cartão de uma alteração proposta pelo assistente. Nada muda antes do clique;
 * quem executa é o app. Depois vira uma linha com o que foi feito, "Abrir" e "Desfazer".
 */
export function ProposalCard({
  chatId,
  card,
  last,
}: {
  chatId: string
  card: ProposalCardState
  last: boolean
}) {
  const { applyProposal, undoProposal, cancelProposal, setDraft } = useAssistant.getState()
  const { icon: Icon, hue } = look(card)
  // --hue é um trio "r g b" (as classes bg-hue/15 e text-hue montam a cor).
  const style = { '--hue': hue === 'danger' ? 'var(--danger)' : `var(--hue-${hue})` } as CSSProperties

  if (card.status === 'applied' || card.status === 'undone') {
    return (
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-surface-1 px-3.5 py-2.5">
        {card.status === 'applied' ? (
          <Check size={15} className="flex-none text-ok" />
        ) : (
          <Undo2 size={15} className="flex-none text-ink-muted" />
        )}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{card.result}</span>
        {card.status === 'applied' && card.open && (
          <Button size="sm" onClick={() => openTarget(card.open!)}>
            {openLabel(card.open)}
          </Button>
        )}
        {card.status === 'applied' && card.canUndo && (
          <Button size="sm" variant="ghost" onClick={() => void undoProposal(chatId, card.id)}>
            Desfazer
          </Button>
        )}
      </div>
    )
  }

  if (card.status === 'canceled') {
    return <div className="text-xs text-ink-faint">Cancelado: {card.title}</div>
  }

  const busy = card.status === 'busy'
  return (
    <div
      style={style}
      className={cn(
        'overflow-hidden rounded-xl border bg-surface-1',
        card.danger ? 'border-danger/40' : 'border-line',
      )}
    >
      <div className="flex items-center gap-2.5 px-4 py-3">
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-hue/15 text-hue">
          <Icon size={15} />
        </span>
        <div className="min-w-0">
          <div className="truncate font-semibold" title={card.title}>
            {card.title}
          </div>
          {card.subtitle && <div className="truncate text-xs text-ink-muted">{card.subtitle}</div>}
        </div>
      </div>
      <div className="border-t border-line">
        <Preview preview={card.preview} />
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line bg-bg px-4 py-3">
        <Button
          variant={card.danger ? 'danger' : 'primary'}
          icon={
            busy ? (
              <Loader2 size={13} className="animate-spin" />
            ) : card.danger ? (
              <Trash2 size={13} />
            ) : (
              <Check size={13} />
            )
          }
          disabled={busy}
          onClick={() => void applyProposal(chatId, card.id)}
        >
          {card.action}
        </Button>
        {last && !card.danger && (
          <Button
            icon={<Pencil size={13} />}
            disabled={busy}
            onClick={() => {
              cancelProposal(chatId, card.id)
              setDraft(`Antes de “${card.title}”, ajuste: `)
            }}
          >
            Editar antes
          </Button>
        )}
        <Button variant="ghost" disabled={busy} onClick={() => cancelProposal(chatId, card.id)}>
          Cancelar
        </Button>
        <span className="flex-1" />
        {card.status === 'error' ? (
          <span role="alert" className="text-xs text-danger [overflow-wrap:anywhere]">
            {card.result}
          </span>
        ) : (
          <span className="text-xs text-ink-faint">Nada muda até você clicar</span>
        )}
      </div>
    </div>
  )
}
