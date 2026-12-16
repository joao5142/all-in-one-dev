import { useMemo, useState } from 'react'
import { Braces, Copy, Save, Trash2 } from 'lucide-react'
import { type HttpResponse } from '@shared/http'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/clipboard'
import { buildTypeScript } from '@/lib/json-tools'
import { useHttpHistory, type HistoryItem } from '../http-store'
import { METHOD_COLOR, formatBytes, prettyBody } from '../http-ui'

type ResponseTab = 'body' | 'headers' | 'history'

export function ResponsePanel({
  response,
  error,
  sending,
  onShow,
  onCurl,
  onSave,
  production,
}: {
  response: HttpResponse | null
  error: string | null
  sending: boolean
  onShow: (response: HttpResponse) => void
  onCurl: (() => void) | null
  onSave: (response: HttpResponse) => void
  production: boolean
}) {
  const [tab, setTab] = useState<ResponseTab>('body')
  const [types, setTypes] = useState<string | null>(null)
  const history = useHttpHistory((s) => s.items)
  const pretty = useMemo(() => (response ? prettyBody(response) : null), [response])
  const tone = !response
    ? ''
    : response.status < 300
      ? 'bg-ok/15 text-ok'
      : response.status < 400
        ? 'bg-warn/15 text-warn'
        : 'bg-danger/10 text-danger'
  const TABS: Array<[ResponseTab, string]> = [
    ['body', 'Corpo'],
    ['headers', `Cabeçalhos${response ? ` ${response.headers.length}` : ''}`],
    ['history', `Histórico${history.length ? ` ${history.length}` : ''}`],
  ]
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        {response ? (
          <>
            <span
              aria-label="Status da resposta"
              className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', tone)}
            >
              {response.status} {response.statusText}
            </span>
            <span className="font-mono text-xs text-ink-muted">
              {response.ms} ms · {formatBytes(response.bytes)}
            </span>
          </>
        ) : (
          <span className="text-xs text-ink-faint">{sending ? 'Enviando…' : 'Sem resposta ainda'}</span>
        )}
        <span className="flex-1" />
        <div role="tablist" className="flex gap-3.5">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'border-b-2 py-1 text-xs',
                tab === id
                  ? 'border-hue font-semibold text-ink'
                  : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && tab !== 'history' && (
        <p
          role="alert"
          className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-[13px] text-danger"
        >
          {error}
        </p>
      )}

      {tab === 'body' && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-line">
          {response && pretty ? (
            response.binary ? (
              <p className="p-3 text-[13px] text-ink-muted">
                A resposta não é texto ({formatBytes(response.bytes)}); o conteúdo não é mostrado.
              </p>
            ) : (
              <CodeEditor
                key={`${response.url}-${response.ms}-${response.bytes}`}
                label="Corpo da resposta"
                value={pretty.text}
                onChange={() => undefined}
                language={pretty.language}
                readOnly
                wrap
                className="h-full"
              />
            )
          ) : (
            !error && (
              <p className="p-3 text-[13px] text-ink-faint">
                Ponha o cursor numa requisição e clique em Enviar (Ctrl+Enter).
              </p>
            )
          )}
        </div>
      )}

      {tab === 'headers' && (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line p-3 font-mono text-xs">
          {response?.url && <p className="mb-2 break-all text-ink-muted">{response.url}</p>}
          {(response?.headers ?? []).map(([k, v], i) => (
            <div key={i} className="flex gap-2 py-0.5">
              <span className="w-40 flex-none truncate text-hue" title={k}>
                {k}
              </span>
              <span className="min-w-0 flex-1 break-all">{v}</span>
            </div>
          ))}
          {!response && <p className="font-sans text-[13px] text-ink-faint">Sem resposta ainda.</p>}
        </div>
      )}

      {tab === 'history' && (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line p-1.5">
          {history.length === 0 && (
            <p className="p-1.5 text-[13px] text-ink-faint">
              As respostas desta sessão aparecem aqui. Nada do histórico vai para o disco.
            </p>
          )}
          {history.map((h: HistoryItem) => (
            <button
              key={h.id}
              type="button"
              onClick={() => {
                onShow(h.response)
                setTab('body')
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-surface-2"
            >
              <span className={cn('w-10 flex-none font-mono font-semibold', METHOD_COLOR[h.method])}>
                {h.method === 'DELETE' ? 'DEL' : h.method}
              </span>
              <span className="min-w-0 flex-1 truncate" title={`${h.name} · ${h.environment}`}>
                {h.name}
              </span>
              <span className="flex-none font-mono text-ink-muted">
                {h.response.status} ·{' '}
                {new Date(h.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
              </span>
            </button>
          ))}
          {history.length > 0 && (
            <Button
              size="sm"
              variant="ghost"
              className="mt-1"
              icon={<Trash2 size={12} />}
              onClick={() => useHttpHistory.getState().clear()}
            >
              Limpar histórico
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-none flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          icon={<Copy size={12} />}
          disabled={!onCurl}
          onClick={() => onCurl?.()}
        >
          Copiar como curl
        </Button>
        <Button
          size="sm"
          variant="outline"
          icon={<Save size={12} />}
          disabled={!response || response.binary}
          onClick={() => response && onSave(response)}
        >
          Salvar resposta
        </Button>
        <Button
          size="sm"
          variant="outline"
          icon={<Braces size={12} />}
          disabled={pretty?.json === undefined}
          onClick={() => pretty?.json !== undefined && setTypes(buildTypeScript(pretty.json, 'Resposta'))}
        >
          Gerar tipo TypeScript
        </Button>
      </div>
      {response?.truncated && (
        <p className="flex-none text-xs text-warn">A resposta passou de 5 MB e foi cortada.</p>
      )}
      {production && (
        <p className="flex-none text-xs text-ink-faint">
          Este ambiente é de produção: POST, PUT, PATCH e DELETE pedem confirmação antes de sair.
        </p>
      )}

      {types !== null && (
        <Modal
          title="Tipo TypeScript da resposta"
          onClose={() => setTypes(null)}
          width="max-w-[640px]"
          footer={
            <>
              <Button variant="ghost" onClick={() => setTypes(null)}>
                Fechar
              </Button>
              <Button
                variant="primary"
                icon={<Copy size={13} />}
                onClick={() => void copyText(types, 'Tipo copiado')}
              >
                Copiar
              </Button>
            </>
          }
        >
          <pre className="max-h-[60vh] overflow-auto rounded-lg bg-surface-1 p-3 font-mono text-xs">
            {types}
          </pre>
        </Modal>
      )}
    </>
  )
}
