import { type RepoStatus } from '@shared/projects'
import { STALE_DAYS, isStale } from '../projects-ui'

export function Attention({ repos }: { repos: RepoStatus[] }) {
  const dirty = repos.filter((r) => r.changed > 0).length
  const ahead = repos.filter((r) => r.ahead > 0).length
  const stale = repos.filter(isStale).length
  if (dirty + ahead + stale === 0) return null
  return (
    <div className="flex flex-col gap-1.5 px-2.5 pt-4 text-xs text-ink-muted">
      <div className="font-semibold text-ink-faint">Precisa de atenção</div>
      {dirty > 0 && (
        <span>
          <b className="text-warn">{dirty}</b> com alterações sem commit
        </span>
      )}
      {ahead > 0 && (
        <span>
          <b className="text-warn">{ahead}</b> com commits sem enviar
        </span>
      )}
      {stale > 0 && (
        <span>
          <b className="text-ink">{stale}</b> parado há mais de {STALE_DAYS} dias
        </span>
      )}
    </div>
  )
}
