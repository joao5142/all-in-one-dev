import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus, Search, Send, Settings2, TriangleAlert, Upload } from 'lucide-react'
import {
  HTTP_TEMPLATE,
  parseHttpFile,
  previewText,
  requestAtLine,
  toCurl,
  type HttpRequest,
  type HttpResponse,
} from '@shared/http'
import { baseName, extOf, parentOf, stripExt } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import type { EditorApi } from '@/components/editor/editor-api'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { EmptyState } from '@/components/ui/EmptyState'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/clipboard'
import { errorMessage } from '@/lib/errors'
import { useHotkey } from '@/lib/useHotkey'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { useLibrary } from '@/platform/library/library-store'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { remapPath, usePathChange } from '@/platform/library/usePathChange'
import { useHttpEnvs, useHttpHistory } from './http-store'
import { AREA, INPUT, METHOD_COLOR, isHttpFile, prettyBody } from './http-ui'
import { ResponsePanel } from './components/ResponsePanel'
import { EnvironmentsDialog } from './components/EnvironmentsDialog'
import { ImportDialog } from './components/ImportDialog'
import { EnvironmentSelect, VariablesPanel } from './components/VariablesPanel'

export function HttpTool() {
  const active = useNav((s) => s.tool) === 'http'
  const environments = useHttpEnvs((s) => s.environments)
  const activeId = useHttpEnvs((s) => s.activeId)
  const env = useMemo(() => environments.find((e) => e.id === activeId) ?? null, [environments, activeId])

  const [path, setPath] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [cursor, setCursor] = useState(0)
  const [filter, setFilter] = useState('')
  const [sending, setSending] = useState(false)
  const [response, setResponse] = useState<HttpResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [envDialog, setEnvDialog] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [secrets, setSecrets] = useState<string[]>([])
  const editor = useRef<EditorApi | null>(null)
  /** O que está gravado em disco, para saber se há o que salvar. */
  const saved = useRef<{ path: string | null; content: string }>({ path: null, content: '' })
  const latest = useRef({ path, content })
  latest.current = { path, content }

  const requests = useMemo(() => (isHttpFile(path) ? parseHttpFile(content) : []), [path, content])
  const index = requestAtLine(requests, cursor)
  const request: HttpRequest | null = requests[index] ?? null

  const loadSecrets = useCallback(() => {
    api.http
      .secretNames()
      .then(setSecrets)
      .catch(() => setSecrets([]))
  }, [])
  useEffect(() => {
    if (active) loadSecrets()
  }, [active, loadSecrets])

  const flush = useCallback(async () => {
    const { path: p, content: c } = latest.current
    if (!p || (saved.current.path === p && saved.current.content === c)) return
    saved.current = { path: p, content: c }
    try {
      await api.library.write(AREA, p, c)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }, [])

  // Salva sozinho pouco depois de parar de digitar.
  useEffect(() => {
    if (!path || (saved.current.path === path && saved.current.content === content)) return
    const timer = setTimeout(() => void flush(), 600)
    return () => clearTimeout(timer)
  }, [path, content, flush])
  useEffect(() => () => void flush(), [flush])

  const open = useCallback(
    async (target: string) => {
      await flush()
      try {
        const text = await api.library.read(AREA, target)
        saved.current = { path: target, content: text }
        setPath(target)
        setContent(text)
        setCursor(0)
        setResponse(null)
        setError(null)
        useNav.getState().touchRecent(AREA, target)
      } catch (err) {
        toast.error(errorMessage(err))
      }
    },
    [flush],
  )
  useOpenRequest(AREA, (p) => void open(p))
  usePathChange(AREA, (from, to) => {
    const next = remapPath(path, from, to)
    if (next === path) return
    saved.current = { path: next, content: saved.current.content }
    setPath(next)
  })

  const newRequest = async () => {
    if (!path || !isHttpFile(path)) {
      const folder = useLibrary.getState().currentFolder[AREA] ?? ''
      const created = await useLibrary.getState().createFile(AREA, folder, 'api.http', HTTP_TEMPLATE)
      if (created) await open(created)
      return
    }
    const next = `${content.replace(/\s+$/, '')}\n\n### Nova requisição\nGET {{baseUrl}}/\n`
    setContent(next)
    const line = next.split('\n').length - 3
    setTimeout(() => editor.current?.revealLine(line), 0)
  }

  const send = async () => {
    if (!request || sending) return
    setSending(true)
    setError(null)
    const input = {
      request: { method: request.method, url: request.url, headers: request.headers, body: request.body },
      environment: env,
    }
    try {
      let result = await api.http.send(input)
      if (result.kind === 'confirm') {
        const ok = await confirm({
          title: 'Enviar mesmo assim?',
          message: result.reasons.join('\n\n'),
          confirmLabel: `Enviar ${request.method}`,
          danger: true,
        })
        if (!ok) return
        result = await api.http.send({ ...input, confirmed: true })
      }
      if (result.kind !== 'response') return
      setResponse(result.response)
      useHttpHistory.getState().add({
        name: request.name,
        method: request.method,
        environment: env?.name ?? 'sem ambiente',
        response: result.response,
      })
    } catch (err) {
      setResponse(null)
      setError(errorMessage(err))
    } finally {
      setSending(false)
    }
  }
  useHotkey('enter', () => void send(), active && Boolean(request))

  const saveResponse = async (res: HttpResponse) => {
    if (!path) return
    const { text, language } = prettyBody(res)
    const name = `${stripExt(baseName(path))}.resposta.${language === 'json' ? 'json' : language === 'text' ? 'txt' : language}`
    const created = await useLibrary.getState().createFile(AREA, parentOf(path), name, text)
    if (created) toast.success(`Resposta salva em HTTP/${created}`)
  }

  const shown = requests
    .map((r, i) => ({ r, i }))
    .filter(
      ({ r }) =>
        !filter.trim() ||
        `${r.method} ${r.name} ${r.url}`.toLowerCase().includes(filter.trim().toLowerCase()),
    )

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="HTTP"
        context={
          <span className="flex min-w-0 items-center gap-2">
            <EnvironmentSelect />
            {env?.production && (
              <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                <TriangleAlert size={12} /> produção
              </span>
            )}
          </span>
        }
        actions={
          <>
            <Button variant="outline" icon={<Upload size={13} />} onClick={() => setImportOpen(true)}>
              Importar
            </Button>
            <Button variant="outline" icon={<Settings2 size={13} />} onClick={() => setEnvDialog(true)}>
              Ambientes
            </Button>
            <Button variant="hue" icon={<Plus size={14} />} onClick={() => void newRequest()}>
              Nova requisição
            </Button>
          </>
        }
      />

      <div className="flex min-h-0 flex-1">
        <ResizablePane
          as="aside"
          id="http.files"
          side="left"
          label="arquivos e requisições"
          defaultSize={250}
          min={190}
          max={460}
          className="flex flex-col border-r border-line"
        >
          <LibraryTree
            area={AREA}
            title="Arquivos .http"
            rootLabel="HTTP"
            activeFile={path}
            onOpenFile={(p) => void open(p)}
            newFile={{ label: 'Novo arquivo .http', defaultName: 'api.http', content: HTTP_TEMPLATE }}
            className="min-h-[120px] flex-1"
          />
          {requests.length > 0 && (
            <div className="flex max-h-[50%] min-h-[110px] flex-col border-t border-line">
              <label className="relative m-2 mb-1 block">
                <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
                <input
                  aria-label="Buscar requisições"
                  placeholder="Buscar requisição…"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className={cn(INPUT, 'w-full pl-8')}
                />
              </label>
              <ul
                aria-label="Requisições deste arquivo"
                className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-2"
              >
                {shown.map(({ r, i }) => (
                  <li key={`${r.line}-${r.name}`}>
                    <button
                      type="button"
                      aria-current={i === index}
                      onClick={() => editor.current?.revealLine(r.line)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px]',
                        i === index ? 'bg-hue/15 font-semibold text-ink' : 'text-ink hover:bg-surface-2',
                      )}
                    >
                      <span
                        className={cn(
                          'w-11 flex-none font-mono text-[11px] font-semibold',
                          METHOD_COLOR[r.method],
                        )}
                      >
                        {r.method === 'DELETE' ? 'DEL' : r.method === 'OPTIONS' ? 'OPT' : r.method}
                      </span>
                      <span className="min-w-0 flex-1 truncate" title={r.name}>
                        {r.name}
                      </span>
                    </button>
                  </li>
                ))}
                {shown.length === 0 && (
                  <li className="px-2 py-1.5 text-xs text-ink-faint">Nada com esse texto.</li>
                )}
              </ul>
            </div>
          )}
        </ResizablePane>

        {!path ? (
          <div className="flex min-w-0 flex-1 items-center justify-center">
            <EmptyState title="Nenhum arquivo aberto">
              <p className="max-w-[420px] text-[13px] text-ink-muted">
                Cada arquivo <code>.http</code> junta as requisições de uma API. Organize em pastas por
                cliente. O token não fica no arquivo: ele entra pelo ambiente e mora no <code>.env</code> do
                app.
              </p>
              <Button
                variant="hue"
                className="mt-3"
                icon={<Plus size={14} />}
                onClick={() => void newRequest()}
              >
                Criar o primeiro arquivo
              </Button>
            </EmptyState>
          </div>
        ) : (
          <>
            <section className="flex min-w-0 flex-1 flex-col gap-3 p-4">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'inline-flex h-[34px] flex-none items-center rounded-lg bg-surface-2 px-2.5 font-mono text-xs font-semibold',
                    METHOD_COLOR[request?.method ?? 'OPTIONS'],
                  )}
                >
                  {request?.method ?? '—'}
                </span>
                <div
                  aria-label="Endereço que será chamado"
                  title={request ? previewText(request.url, env) : undefined}
                  className="flex h-[34px] min-w-0 flex-1 items-center overflow-hidden whitespace-nowrap rounded-lg border border-line bg-surface-1 px-2.5 font-mono text-[12.5px]"
                >
                  {request ? (
                    <span className="truncate">{previewText(request.url, env)}</span>
                  ) : (
                    <span className="text-ink-faint">
                      {isHttpFile(path)
                        ? 'Escreva uma requisição: GET https://…'
                        : 'Este arquivo não é .http'}
                    </span>
                  )}
                </div>
                <Button
                  variant="hue"
                  className="h-[34px]"
                  icon={<Send size={13} />}
                  disabled={!request || sending}
                  title="Enviar a requisição onde o cursor está (Ctrl+Enter)"
                  onClick={() => void send()}
                >
                  {sending ? 'Enviando…' : 'Enviar'}
                </Button>
              </div>
              <div
                className="min-h-0 flex-1 overflow-hidden rounded-xl border border-line"
                // Antes do editor: nele, Ctrl+Enter abriria uma linha em branco no meio da requisição.
                onKeyDownCapture={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault()
                    e.stopPropagation()
                    void send()
                  }
                }}
              >
                <CodeEditor
                  key={path}
                  label="Arquivo de requisições"
                  value={content}
                  onChange={setContent}
                  language={isHttpFile(path) ? 'http' : extOf(path) === 'json' ? 'json' : 'text'}
                  apiRef={editor}
                  onCursorLine={setCursor}
                  placeholder={'### Nome da requisição\nGET {{baseUrl}}/caminho\nAccept: application/json'}
                  className="h-full"
                />
              </div>
              <VariablesPanel
                env={env}
                request={request}
                secrets={secrets}
                onEdit={() => setEnvDialog(true)}
              />
            </section>

            <ResizablePane
              as="section"
              id="http.response"
              side="right"
              label="resposta"
              defaultSize={430}
              min={300}
              max={900}
              rest={600}
              className="flex flex-col gap-3 border-l border-line p-4"
            >
              <ResponsePanel
                response={response}
                error={error}
                sending={sending}
                onShow={setResponse}
                onCurl={
                  request
                    ? () => void copyText(toCurl(request, env), 'curl copiado, com os segredos como $NOME')
                    : null
                }
                onSave={(res) => void saveResponse(res)}
                production={Boolean(env?.production)}
              />
            </ResizablePane>
          </>
        )}
      </div>

      {importOpen && (
        <ImportDialog
          onClose={() => setImportOpen(false)}
          onCreated={(p) => {
            void open(p)
            toast.success(`Importado em HTTP/${p}`)
          }}
        />
      )}
      {envDialog && (
        <EnvironmentsDialog
          secrets={secrets}
          onClose={() => {
            setEnvDialog(false)
            loadSecrets()
          }}
        />
      )}
    </div>
  )
}
