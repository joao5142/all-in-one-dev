import { useState } from 'react'
import { Globe, KeyRound, Plus, Trash2 } from 'lucide-react'
import { secretName, type HttpEnvironment } from '@shared/http'
import { Button, IconButton } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { Modal } from '@/components/ui/Modal'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { plainValueProblem, useHttpEnvs } from '../http-store'
import { INPUT } from '../http-ui'

interface VarRow {
  key: string
  value: string
  secret: boolean
}

interface EnvDraft {
  id: string
  name: string
  production: boolean
  rows: VarRow[]
}

const toDraft = (env: HttpEnvironment): EnvDraft => ({
  id: env.id,
  name: env.name,
  production: env.production,
  rows: Object.entries(env.vars).map(([key, value]) => {
    const secret = secretName(value)
    return { key, value: secret ?? value, secret: secret !== null }
  }),
})

const newDraft = (): EnvDraft => ({
  id: `env-${Date.now().toString(36)}`,
  name: '',
  production: false,
  rows: [{ key: 'baseUrl', value: '', secret: false }],
})

export function EnvironmentsDialog({ secrets, onClose }: { secrets: string[]; onClose: () => void }) {
  const environments = useHttpEnvs((s) => s.environments)
  const activeId = useHttpEnvs((s) => s.activeId)
  const [draft, setDraft] = useState<EnvDraft>(() => {
    const current = environments.find((e) => e.id === activeId) ?? environments[0]
    return current ? toDraft(current) : newDraft()
  })
  const [error, setError] = useState<string | null>(null)
  const exists = environments.some((e) => e.id === draft.id)

  const setRow = (i: number, patch: Partial<VarRow>) =>
    setDraft((d) => ({ ...d, rows: d.rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))

  const save = (): boolean => {
    const vars: Record<string, string> = {}
    for (const row of draft.rows) {
      const key = row.key.trim()
      const value = row.value.trim()
      if (!key && !value) continue
      if (!/^[\w.-]{1,60}$/.test(key)) {
        setError(`Nome de variável inválido: “${key || '(vazio)'}”. Use letras, números, ponto, hífen ou _.`)
        return false
      }
      if (row.secret && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(value)) {
        setError(`Em “${key}”, informe o NOME da variável do .env (ex.: ACME_HML_TOKEN), não o valor.`)
        return false
      }
      if (row.secret && /^OPENROUTER_/i.test(value)) {
        setError('As chaves do próprio app (OPENROUTER_…) não podem ser usadas em requisições.')
        return false
      }
      vars[key] = row.secret ? `env:${value}` : value
    }
    const problem = useHttpEnvs
      .getState()
      .save({ id: draft.id, name: draft.name.trim(), production: draft.production, vars })
    setError(problem)
    if (!problem) toast.success('Ambiente salvo')
    return !problem
  }

  const remove = async () => {
    const ok = await confirm({
      title: `Excluir o ambiente “${draft.name}”?`,
      confirmLabel: 'Excluir',
      danger: true,
    })
    if (!ok) return
    useHttpEnvs.getState().remove(draft.id)
    const rest = useHttpEnvs.getState().environments
    setDraft(rest[0] ? toDraft(rest[0]) : newDraft())
    setError(null)
  }

  return (
    <Modal
      title="Ambientes"
      onClose={onClose}
      width="max-w-[760px]"
      footer={
        <>
          {exists && (
            <Button variant="danger" className="mr-auto" onClick={() => void remove()}>
              Excluir ambiente
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          <Button variant="primary" onClick={() => save()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex gap-4 text-[13px]">
        <nav aria-label="Lista de ambientes" className="flex w-44 flex-none flex-col gap-0.5">
          {environments.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-current={e.id === draft.id}
              onClick={() => {
                setDraft(toDraft(e))
                setError(null)
              }}
              className={cn(
                'flex items-center gap-1.5 truncate rounded-md px-2 py-1.5 text-left',
                e.id === draft.id ? 'bg-surface-2 font-semibold' : 'hover:bg-surface-2',
              )}
            >
              <span
                className={cn('h-1.5 w-1.5 flex-none rounded-full', e.production ? 'bg-danger' : 'bg-warn')}
              />
              <span className="truncate">{e.name}</span>
            </button>
          ))}
          <button
            type="button"
            className="mt-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-left text-xs text-hue hover:underline"
            onClick={() => {
              setDraft(newDraft())
              setError(null)
            }}
          >
            <Plus size={12} /> Novo ambiente
          </button>
        </nav>

        <form
          className="flex min-w-0 flex-1 flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          <label className="flex flex-col gap-1 text-xs font-semibold text-ink-faint">
            Nome
            <input
              autoFocus
              value={draft.name}
              placeholder="Acme · homologação"
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className={cn(INPUT, 'w-full font-normal text-ink')}
            />
          </label>
          <label className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={draft.production}
              onChange={(e) => setDraft({ ...draft, production: e.target.checked })}
            />
            <span>
              É produção
              <span className="block text-xs text-ink-faint">
                POST, PUT, PATCH e DELETE pedem confirmação antes de enviar.
              </span>
            </span>
          </label>

          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-ink-faint">Variáveis</span>
            {draft.rows.map((row, i) => {
              const problem = row.secret ? null : plainValueProblem(row.key, row.value)
              return (
                <div key={i} className="flex flex-col gap-1">
                  <div className="flex items-center gap-1.5">
                    <input
                      aria-label={`Nome da variável ${i + 1}`}
                      value={row.key}
                      placeholder="nome"
                      onChange={(e) => setRow(i, { key: e.target.value })}
                      className={cn(INPUT, 'w-32 flex-none font-mono')}
                    />
                    <input
                      aria-label={`Valor da variável ${i + 1}`}
                      value={row.value}
                      list={row.secret ? 'http-secret-names' : undefined}
                      placeholder={row.secret ? 'NOME_NO_ENV' : 'valor'}
                      onChange={(e) => setRow(i, { value: e.target.value })}
                      className={cn(INPUT, 'flex-1 font-mono')}
                    />
                    <label
                      className="flex flex-none cursor-pointer items-center gap-1 text-xs text-ink-muted"
                      title="O valor fica no .env do app; aqui entra só o nome da variável"
                    >
                      <input
                        type="checkbox"
                        aria-label={`Variável ${i + 1} é segredo`}
                        checked={row.secret}
                        onChange={(e) => setRow(i, { secret: e.target.checked, value: '' })}
                      />
                      <KeyRound size={12} /> segredo
                    </label>
                    <IconButton
                      label={`Remover variável ${i + 1}`}
                      onClick={() => setDraft({ ...draft, rows: draft.rows.filter((_, j) => j !== i) })}
                    >
                      <Trash2 size={13} />
                    </IconButton>
                  </div>
                  {row.secret && row.value && !secrets.includes(row.value) && (
                    <span className="pl-[140px] text-xs text-warn">
                      {row.value} ainda não está no .env do app.
                    </span>
                  )}
                  {problem && <span className="pl-[140px] text-xs text-danger">{problem}</span>}
                </div>
              )
            })}
            <datalist id="http-secret-names">
              {secrets.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                icon={<Plus size={12} />}
                onClick={() =>
                  setDraft({ ...draft, rows: [...draft.rows, { key: '', value: '', secret: false }] })
                }
              >
                Variável
              </Button>
              <Button
                size="sm"
                variant="outline"
                icon={<KeyRound size={12} />}
                onClick={() =>
                  void api.assistant
                    .openEnvFile()
                    .then((file) => toast.info(`Abrindo ${file}`))
                    .catch((err) => toast.error(errorMessage(err)))
                }
              >
                Abrir o .env do app
              </Button>
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-2.5 text-danger">
              {error}
            </p>
          )}
          <p className="flex items-start gap-1.5 text-xs text-ink-faint">
            <Globe size={12} className="mt-0.5 flex-none" />
            <span>
              Token, senha e chave entram como segredo: no <code>.env</code> do app fica a linha{' '}
              <code>NOME=valor</code>, e aqui só o nome. O valor é lido na hora de enviar, não aparece na
              tela, não vai para o arquivo .http nem para o backup, e o Assistente não enxerga a pasta HTTP.
            </span>
          </p>
        </form>
      </div>
    </Modal>
  )
}
