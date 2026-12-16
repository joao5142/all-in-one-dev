import { Loader2 } from 'lucide-react'
import { WRITE_KINDS, type AssistantActivity } from '@shared/assistant'
import { ACTIVITY_VERB } from '@/lib/chat'
import { cn } from '@/lib/cn'

/**
 * Uma ação do modelo na lista de passos: rodando, feita ou recusada. Com
 * `onOpenSql`, mostra o SQL que rodou e o botão para abrir no editor.
 */
export function ActivityLine({
  activity,
  verbs = ACTIVITY_VERB,
  onOpenSql,
}: {
  activity: AssistantActivity
  verbs?: Record<string, string>
  onOpenSql?: (sql: string) => void
}) {
  const wrote = WRITE_KINDS.includes(activity.kind)
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline gap-2">
        {activity.running ? (
          <Loader2 size={11} className="flex-none animate-spin self-center text-ink-muted" />
        ) : (
          <span className={activity.ok ? (wrote ? 'text-warn' : 'text-ok') : 'text-danger'}>
            {activity.ok ? '✓' : '✕'}
          </span>
        )}
        <span className="flex-none text-ink-muted">
          {activity.running ? 'rodando' : activity.ok ? (verbs[activity.kind] ?? activity.kind) : 'recusado'}
        </span>
        <span className="min-w-0 truncate" title={activity.target}>
          {activity.target}
        </span>
        <span className="flex-1" />
        <span
          className={cn('max-w-[45%] truncate', activity.ok ? 'text-ink-muted' : 'text-danger')}
          title={activity.detail}
        >
          {activity.detail}
        </span>
      </div>
      {activity.sql && onOpenSql && (
        <div className="group relative">
          <pre className="max-h-24 overflow-auto whitespace-pre-wrap rounded-md bg-bg px-2 py-1.5 font-mono text-[11px] text-ink-muted">
            {activity.sql}
          </pre>
          <button
            type="button"
            onClick={() => onOpenSql(activity.sql!)}
            className="absolute right-1 top-1 rounded-sm bg-surface-2 px-1.5 py-0.5 text-[10px] text-ink-muted opacity-0 hover:text-ink group-hover:opacity-100"
          >
            abrir no editor
          </button>
        </div>
      )}
    </li>
  )
}
