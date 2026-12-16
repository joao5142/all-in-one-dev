import { useMemo } from 'react'
import { secretName, variablesIn, type HttpEnvironment, type HttpRequest } from '@shared/http'
import { cn } from '@/lib/cn'
import { useHttpEnvs } from '../http-store'

export function EnvironmentSelect() {
  const environments = useHttpEnvs((s) => s.environments)
  const activeId = useHttpEnvs((s) => s.activeId)
  return (
    <select
      aria-label="Ambiente"
      value={activeId ?? ''}
      onChange={(e) => useHttpEnvs.getState().setActive(e.target.value || null)}
      className="h-8 max-w-[260px] rounded-lg border border-line bg-surface-1 px-2 text-[13px] outline-hidden"
    >
      <option value="">Sem ambiente</option>
      {environments.map((e) => (
        <option key={e.id} value={e.id}>
          {e.name}
        </option>
      ))}
    </select>
  )
}

export function VariablesPanel({
  env,
  request,
  secrets,
  onEdit,
}: {
  env: HttpEnvironment | null
  request: HttpRequest | null
  secrets: string[]
  onEdit: () => void
}) {
  const used = useMemo(
    () =>
      request
        ? variablesIn([request.url, ...request.headers.map(([, v]) => v), request.body].join('\n'))
        : [],
    [request],
  )
  const missing = used.filter((name) => env?.vars[name] === undefined)
  const rows = Object.entries(env?.vars ?? {})
  return (
    <div
      aria-label="Variáveis do ambiente"
      className="flex max-h-[30%] flex-none flex-col gap-1.5 overflow-y-auto rounded-xl border border-line bg-surface-1 p-3 text-xs"
    >
      <div className="flex items-center gap-2">
        <b className="text-ink-faint">{env ? `Variáveis de “${env.name}”` : 'Nenhum ambiente escolhido'}</b>
        <span className="flex-1" />
        <button type="button" className="text-ink-muted underline-offset-2 hover:underline" onClick={onEdit}>
          {env ? 'Editar' : 'Criar ambiente'}
        </button>
      </div>
      {rows.map(([name, value]) => {
        const secret = secretName(value)
        const inUse = used.includes(name)
        return (
          <div key={name} className={cn('flex gap-2 font-mono', !inUse && request && 'opacity-55')}>
            <span className="w-28 flex-none truncate text-hue" title={name}>
              {name}
            </span>
            <span className="min-w-0 flex-1 truncate" title={secret ? undefined : value}>
              {secret ? `•••••••• (${secret})` : value}
            </span>
            {secret && (
              <span
                className={cn(
                  'flex-none font-sans',
                  secrets.includes(secret) ? 'text-ink-faint' : 'text-danger',
                )}
              >
                {secrets.includes(secret) ? '.env, nunca salvo' : 'falta no .env'}
              </span>
            )}
          </div>
        )
      })}
      {missing.map((name) => (
        <div key={name} className="flex gap-2 font-mono">
          <span className="w-28 flex-none truncate text-warn">{name}</span>
          <span className="flex-1 font-sans text-warn">sem valor neste ambiente</span>
        </div>
      ))}
      {env && rows.length === 0 && missing.length === 0 && (
        <p className="text-ink-faint">Este ambiente ainda não tem variáveis.</p>
      )}
    </div>
  )
}
