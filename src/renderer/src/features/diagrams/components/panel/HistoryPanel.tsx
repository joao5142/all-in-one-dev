import React, { useEffect, useMemo } from 'react'
import { confirm } from '@/components/ui/dialogs'
import { useDiagramStore } from '../../store/diagramStore'

interface HistoryPanelProps {
  open: boolean
  onClose: () => void
}

// Shows the full timeline (past entries, current state, future entries) and
// lets the user jump to any snapshot. This is the visual counterpart to
// Ctrl+Z/Ctrl+Y — you can see what happened and go back to any state.
export const HistoryPanel: React.FC<HistoryPanelProps> = ({ open, onClose }) => {
  const past = useDiagramStore((s) => s.past)
  const future = useDiagramStore((s) => s.future)
  const jumpToHistory = useDiagramStore((s) => s.jumpToHistory)
  const clearHistory = useDiagramStore((s) => s.clearHistory)
  const undo = useDiagramStore((s) => s.undo)
  const redo = useDiagramStore((s) => s.redo)

  useEffect(() => {
    if (!open) return
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [open, onClose])

  const entries = useMemo(() => {
    // Build the unified timeline. The "current" row sits between past and
    // future. We reverse past so that the newest change appears on top.
    const list: Array<{
      label: string
      timestamp: number
      targetPastIndex: number // what jumpToHistory expects
      kind: 'past' | 'current' | 'future'
    }> = []
    // future[0] is the nearest redo; show future on top (newest-first).
    for (let i = future.length - 1; i >= 0; i--) {
      const f = future[i]
      list.push({
        label: f.label,
        timestamp: f.timestamp,
        // Position in the combined timeline: past.length (current) + 1 + i
        targetPastIndex: past.length + 1 + i,
        kind: 'future',
      })
    }
    list.push({
      label: 'Estado atual',
      timestamp: Date.now(),
      targetPastIndex: past.length,
      kind: 'current',
    })
    for (let i = past.length - 1; i >= 0; i--) {
      const p = past[i]
      list.push({
        label: p.label,
        timestamp: p.timestamp,
        targetPastIndex: i,
        kind: 'past',
      })
    }
    return list
  }, [past, future])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[1px] flex" onClick={onClose}>
      <aside
        className="ml-auto h-full w-[360px] bg-surface-1 shadow-2xl flex flex-col border-l border-line"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center justify-between px-4 py-3 border-b border-line">
          <div className="flex items-center gap-2">
            <HistoryIcon />
            <h2 className="text-sm font-semibold text-ink">Histórico</h2>
            <span className="text-[11px] text-ink-faint">{past.length + future.length} alteração(ões)</span>
          </div>
          <button
            onClick={onClose}
            title="Fechar"
            className="p-1 rounded-sm hover:bg-surface-2 text-ink-muted"
          >
            <CloseIcon />
          </button>
        </header>

        <div className="flex items-center gap-1 px-3 py-2 border-b border-line text-xs">
          <button
            onClick={() => undo()}
            disabled={past.length === 0}
            className={
              'px-2 py-1 rounded-sm border transition ' +
              (past.length === 0
                ? 'text-ink-faint border-line cursor-not-allowed'
                : 'text-ink border-line hover:bg-surface-2')
            }
            title="Desfazer (Ctrl+Z)"
          >
            ← Desfazer
          </button>
          <button
            onClick={() => redo()}
            disabled={future.length === 0}
            className={
              'px-2 py-1 rounded-sm border transition ' +
              (future.length === 0
                ? 'text-ink-faint border-line cursor-not-allowed'
                : 'text-ink border-line hover:bg-surface-2')
            }
            title="Refazer (Ctrl+Y)"
          >
            Refazer →
          </button>
          <div className="flex-1" />
          {past.length + future.length > 0 && (
            <button
              onClick={async () => {
                const ok = await confirm({
                  title: 'Limpar todo o histórico?',
                  message: 'Esta ação não pode ser desfeita.',
                  confirmLabel: 'Limpar',
                  danger: true,
                })
                if (ok) clearHistory()
              }}
              className="px-2 py-1 rounded-sm text-ink-muted hover:text-rose-400 hover:bg-danger/10 transition"
              title="Limpar histórico"
            >
              Limpar
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {entries.length === 1 ? (
            <div className="p-6 text-center text-[12px] text-ink-muted">
              Nenhuma alteração registrada ainda.
              <div className="mt-1 text-[11px] text-ink-faint">
                Suas ações (adicionar tabela, editar coluna, importar, etc.) vão aparecer aqui.
              </div>
            </div>
          ) : (
            <ol>
              {entries.map((e, i) => (
                <HistoryRow
                  key={e.kind + ':' + e.targetPastIndex + ':' + i}
                  label={e.label}
                  timestamp={e.timestamp}
                  kind={e.kind}
                  onClick={
                    e.kind === 'current'
                      ? undefined
                      : () => {
                          jumpToHistory(e.targetPastIndex)
                        }
                  }
                />
              ))}
            </ol>
          )}
        </div>
      </aside>
    </div>
  )
}

const HistoryRow: React.FC<{
  label: string
  timestamp: number
  kind: 'past' | 'current' | 'future'
  onClick?: () => void
}> = ({ label, timestamp, kind, onClick }) => {
  const bg =
    kind === 'current'
      ? 'bg-accent/10 border-l-2 border-indigo-500'
      : kind === 'future'
        ? 'bg-surface-1 opacity-70'
        : 'bg-surface-1'
  return (
    <li
      className={
        'relative px-4 py-2.5 border-b border-line text-[12px] group ' +
        bg +
        (onClick ? ' cursor-pointer hover:bg-surface-2' : '')
      }
      onClick={onClick}
      title={onClick ? 'Clique para voltar a este estado' : 'Estado atual'}
    >
      <div className="flex items-start gap-2">
        <span
          className={
            'mt-1 w-2 h-2 rounded-full shrink-0 ' +
            (kind === 'current'
              ? 'bg-indigo-500 ring-2 ring-indigo-500/40'
              : kind === 'future'
                ? 'bg-amber-400'
                : 'bg-surface-3')
          }
        />
        <div className="flex-1 min-w-0">
          <div className={'truncate ' + (kind === 'current' ? 'text-indigo-300 font-semibold' : 'text-ink')}>
            {label}
          </div>
          <div className="flex items-center gap-2 text-[10px] text-ink-faint mt-0.5">
            <span>{formatRelativeTime(timestamp)}</span>
            {kind === 'future' && (
              <span className="px-1 py-px rounded-sm bg-amber-500/15 text-amber-300 font-semibold">
                REFAZER
              </span>
            )}
            {kind === 'current' && (
              <span className="px-1 py-px rounded-sm bg-accent/20 text-indigo-300 font-semibold">AQUI</span>
            )}
          </div>
        </div>
      </div>
    </li>
  )
}

function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 10_000) return 'agora'
  if (diff < 60_000) return Math.floor(diff / 1000) + 's atrás'
  if (diff < 3_600_000) return Math.floor(diff / 60_000) + 'min atrás'
  if (diff < 86_400_000) return Math.floor(diff / 3_600_000) + 'h atrás'
  const d = new Date(ts)
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const HistoryIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="text-indigo-300"
  >
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <polyline points="3 3 3 8 8 8" />
    <polyline points="12 7 12 12 15 13" />
  </svg>
)

const CloseIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </svg>
)
