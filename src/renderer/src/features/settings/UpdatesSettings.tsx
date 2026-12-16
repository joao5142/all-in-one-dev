import { RefreshCw, RotateCw } from 'lucide-react'
import type { UpdateState } from '@shared/updates'
import { Button } from '@/components/ui/Button'
import { SettingRow } from '@/components/ui/SettingRow'
import { Status } from '@/components/ui/Status'
import { api } from '@/lib/api'
import { relativeTime } from '@/lib/time'
import { useUpdates } from '@/platform/updates/updates-store'

/** Versão atual, situação da atualização e a busca automática. */
export function UpdatesSettings() {
  const info = useUpdates((s) => s.info)
  const { check, install, setAuto } = useUpdates.getState()
  if (!info) return <p className="text-ink-muted">Carregando…</p>
  const { state } = info
  const busy = state.status === 'checking' || state.status === 'downloading'
  return (
    <div className="flex flex-col gap-3">
      <SettingRow
        label="Versão"
        action={
          state.status === 'ready' ? (
            <Button size="sm" variant="primary" icon={<RotateCw size={12} />} onClick={() => void install()}>
              Reiniciar e atualizar
            </Button>
          ) : state.status !== 'unsupported' ? (
            <Button size="sm" icon={<RefreshCw size={12} />} disabled={busy} onClick={() => void check()}>
              Procurar agora
            </Button>
          ) : undefined
        }
      >
        <span className="font-mono text-xs">{info.current}</span>
      </SettingRow>
      <div className="flex flex-wrap items-center gap-3 pl-[156px]">
        <StateLine state={state} />
        {state.status === 'ready' && (
          <button
            type="button"
            className="text-xs text-accent hover:underline"
            onClick={() => void api.updates.openNotes(state.version)}
          >
            O que mudou
          </button>
        )}
      </div>
      {state.status !== 'unsupported' && (
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={info.auto}
            onChange={(e) => void setAuto(e.target.checked)}
            className="accent-[rgb(var(--accent))]"
          />
          Procurar sozinho ao abrir e a cada 6 horas
        </label>
      )}
      <p className="text-xs text-ink-muted">
        As versões vêm da página do projeto no GitHub. O instalador é baixado em segundo plano, conferido e só
        troca o programa ao reiniciar. Seus dados e a biblioteca não mudam.
      </p>
    </div>
  )
}

function StateLine({ state }: { state: UpdateState }) {
  switch (state.status) {
    case 'unsupported':
      return <Status tone="muted">{state.reason}</Status>
    case 'idle':
      return <Status tone="muted">ainda não procurou</Status>
    case 'checking':
      return <Status tone="muted">procurando…</Status>
    case 'up-to-date':
      return <Status tone="ok">em dia · conferido {relativeTime(state.checkedAt)}</Status>
    case 'downloading':
      return (
        <Status tone="warn">
          baixando a versão {state.version} · {state.percent}%
        </Status>
      )
    case 'ready':
      return <Status tone="ok">versão {state.version} pronta para instalar</Status>
    case 'error':
      return <Status tone="danger">{state.message}</Status>
  }
}
