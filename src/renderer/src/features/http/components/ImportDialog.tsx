import { useMemo, useRef, useState } from 'react'
import { FileUp, KeyRound, Upload } from 'lucide-react'
import { validateName } from '@shared/library'
import { importRequests, toHttpFile, type ImportResult } from '@shared/http-import'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { useLibrary } from '@/platform/library/library-store'
import { AREA, METHOD_COLOR } from '../http-ui'

const KIND_LABEL: Record<ImportResult['kind'], string> = {
  curl: 'cURL',
  openapi: 'OpenAPI',
  postman: 'Postman',
}

/** "Loja API v2" -> "loja-api-v2" */
const slug = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'importado'

/**
 * Importa um cURL colado, uma especificação OpenAPI (JSON ou YAML) ou uma
 * coleção do Postman para um arquivo .http novo. Segredos viram variáveis.
 */
export function ImportDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void
  onCreated: (path: string) => void
}) {
  const [text, setText] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const parsed = useMemo((): { result: ImportResult | null; error: string | null } => {
    if (!text.trim()) return { result: null, error: null }
    try {
      return { result: importRequests(text), error: null }
    } catch (err) {
      return { result: null, error: errorMessage(err) }
    }
  }, [text])
  const result = parsed.result
  const fileName = (name.trim() || (result ? slug(result.title) : '')).replace(/\.http$/i, '')
  const nameProblem = fileName ? validateName(`${fileName}.http`) : null

  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return
    if (file.size > 5_000_000) {
      setSaveError('Arquivo grande demais para importar (máximo 5 MB).')
      return
    }
    setText(await file.text())
    if (!name) setName(slug(file.name.replace(/\.(json|ya?ml|txt|sh)$/i, '')))
  }

  const create = async (): Promise<void> => {
    if (!result || nameProblem) return
    setBusy(true)
    setSaveError(null)
    try {
      const folder = useLibrary.getState().currentFolder[AREA] ?? ''
      const created = await useLibrary
        .getState()
        .createFile(AREA, folder, `${fileName}.http`, toHttpFile(result))
      if (created) {
        onCreated(created)
        onClose()
      }
    } catch (err) {
      setSaveError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Importar requisições"
      subtitle="Cole um cURL, uma especificação OpenAPI (JSON ou YAML) ou uma coleção do Postman."
      icon={<Upload size={18} />}
      onClose={onClose}
      width="max-w-[760px]"
      scroll
      footerStart={
        result && (
          <span role="status" className="text-[12.5px] text-ink-muted">
            {KIND_LABEL[result.kind]} · {result.requests.length}{' '}
            {result.requests.length === 1 ? 'requisição' : 'requisições'}
          </span>
        )
      }
      footer={
        <Button
          variant="hue"
          disabled={!result || busy || Boolean(nameProblem)}
          onClick={() => void create()}
        >
          Criar {fileName ? `${fileName}.http` : 'arquivo'}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" icon={<FileUp size={13} />} onClick={() => fileInput.current?.click()}>
            Escolher arquivo…
          </Button>
          <span className="text-xs text-ink-muted">.json, .yaml ou o texto do cURL</span>
          <input
            ref={fileInput}
            type="file"
            accept=".json,.yaml,.yml,.txt,.sh,application/json"
            className="hidden"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </div>
        <textarea
          aria-label="Conteúdo para importar"
          value={text}
          onChange={(e) => setText(e.target.value)}
          spellCheck={false}
          rows={9}
          placeholder={
            "curl -X POST 'https://api.exemplo.com/v1/itens' \\\n  -H 'Content-Type: application/json' \\\n  -d '{\"nome\": \"teste\"}'"
          }
          className="w-full resize-y rounded-[9px] border border-line bg-surface-1 px-3 py-2 font-mono text-xs outline-hidden placeholder:text-ink-faint focus:border-hue"
        />
        {parsed.error && (
          <p role="alert" className="text-[12.5px] text-danger">
            {parsed.error}
          </p>
        )}
        {result && (
          <>
            {result.removedSecrets.length > 0 && (
              <div className="flex gap-2 rounded-[10px] border border-ok/30 bg-ok/5 px-3 py-2.5 text-[12.5px]">
                <KeyRound size={14} className="mt-0.5 flex-none text-ok" />
                <span>
                  <b>Segredos fora do arquivo:</b> {result.removedSecrets.join(', ')} viraram variáveis.
                  Guarde os valores no <code className="font-mono">.env</code> do app e, no ambiente, use{' '}
                  <code className="font-mono">env:NOME</code>.
                </span>
              </div>
            )}
            <div className="rounded-[10px] border border-line bg-surface-1">
              <ul aria-label="Requisições encontradas" className="max-h-56 overflow-y-auto py-1">
                {result.requests.slice(0, 200).map((r, i) => (
                  <li key={i} className="flex items-center gap-2 px-3 py-1 text-[12.5px]">
                    <span
                      className={cn(
                        'w-14 flex-none font-mono text-[11px] font-semibold',
                        METHOD_COLOR[r.method],
                      )}
                    >
                      {r.method}
                    </span>
                    <span className="min-w-0 flex-none truncate font-medium">{r.name}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-faint">
                      {r.url}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            {result.variables.length > 0 && (
              <p className="text-xs text-ink-muted">
                Variáveis para o ambiente:{' '}
                {result.variables.map((v) => (
                  <code key={v} className="mr-1 rounded-sm bg-surface-2 px-1 font-mono">
                    {`{{${v}}}`}
                  </code>
                ))}
                {result.baseUrl && (
                  <>
                    {' '}
                    · baseUrl da especificação: <code className="font-mono">{result.baseUrl}</code>
                  </>
                )}
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium">Nome do arquivo</span>
              <input
                aria-label="Nome do arquivo"
                value={name}
                placeholder={slug(result.title)}
                onChange={(e) => setName(e.target.value)}
                className="h-9 rounded-[9px] border border-line bg-surface-1 px-3 text-[13px] outline-hidden focus:border-hue"
              />
              {nameProblem && <span className="text-xs text-danger">{nameProblem}</span>}
            </label>
          </>
        )}
        {saveError && (
          <p role="alert" className="text-[12.5px] text-danger">
            {saveError}
          </p>
        )}
      </div>
    </Modal>
  )
}
