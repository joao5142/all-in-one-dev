import { useMemo, useState } from 'react'
import { ArrowRight, Copy, GitCompareArrows, Loader2 } from 'lucide-react'
import { databaseLabel, ENV_LABEL, type SqlConnection } from '@shared/sql'
import { CHANGE_LABEL, diffSchemas, type SchemaChange, type SchemaDiff } from '@shared/sql-schema'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { useSql } from '../sql-store'
import { ENV_DOT } from '../sql-ui'

const SELECT =
  'h-9 w-full min-w-0 rounded-[9px] border border-line bg-surface-1 px-2.5 text-[13px] outline-hidden focus:border-hue'

const label = (c: SqlConnection): string =>
  `${c.project} · ${ENV_LABEL[c.env]} · ${databaseLabel(c) || c.host}`

const TONE: Record<SchemaChange['kind'], string> = {
  'table-missing': 'text-danger',
  'column-missing': 'text-danger',
  'index-missing': 'text-warn',
  'table-extra': 'text-ink-muted',
  'column-extra': 'text-ink-muted',
  'index-extra': 'text-ink-muted',
  'column-changed': 'text-warn',
  'index-changed': 'text-warn',
}

/** Texto da diferença para colar num ticket ou no chat. */
function diffText(base: string, target: string, diff: SchemaDiff): string {
  const lines = [`Comparação de estrutura: ${base} → ${target}`, '']
  for (const c of diff.changes)
    lines.push(
      `- ${CHANGE_LABEL[c.kind]}: ${c.table}${c.name ? `.${c.name}` : ''}${c.detail ? ` (${c.detail})` : ''}`,
    )
  if (!diff.changes.length) lines.push('Nenhuma diferença.')
  return lines.join('\n')
}

/**
 * Compara tabelas, colunas e índices de duas conexões (ex.: dev e produção).
 * Só lê o schema dos dois lados: nenhum dado é lido nem alterado.
 */
export function SchemaCompareDialog({
  current,
  onClose,
}: {
  current: SqlConnection | null
  onClose: () => void
}) {
  const connections = useSql((s) => s.connections)
  const sameProject = useMemo(
    () => (current ? connections.filter((c) => c.project === current.project && c.id !== current.id) : []),
    [connections, current],
  )
  const [baseId, setBaseId] = useState(current?.id ?? connections[0]?.id ?? '')
  const [targetId, setTargetId] = useState(
    (sameProject.find((c) => c.env === 'prod') ?? sameProject[0] ?? connections.find((c) => c.id !== baseId))
      ?.id ?? '',
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [diff, setDiff] = useState<SchemaDiff | null>(null)
  const [truncated, setTruncated] = useState(false)

  const base = connections.find((c) => c.id === baseId) ?? null
  const target = connections.find((c) => c.id === targetId) ?? null

  const compare = async (): Promise<void> => {
    if (!base || !target) return
    setBusy(true)
    setError(null)
    setDiff(null)
    try {
      const [a, b] = await Promise.all([
        api.sql.schema(base.id, base.database),
        api.sql.schema(target.id, target.database),
      ])
      setDiff(diffSchemas(a, b))
      setTruncated(a.truncated || b.truncated)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const picker = (value: string, set: (v: string) => void, aria: string) => (
    <select
      aria-label={aria}
      value={value}
      onChange={(e) => (set(e.target.value), setDiff(null))}
      className={SELECT}
    >
      {connections.map((c) => (
        <option key={c.id} value={c.id}>
          {label(c)}
        </option>
      ))}
    </select>
  )

  const grouped = useMemo(() => {
    const map = new Map<string, SchemaChange[]>()
    for (const c of diff?.changes ?? []) map.set(c.table, [...(map.get(c.table) ?? []), c])
    return [...map.entries()]
  }, [diff])

  return (
    <Modal
      title="Comparar estruturas"
      subtitle="O que falta ou sobra de tabela, coluna e índice entre dois bancos. Só lê o schema."
      icon={<GitCompareArrows size={18} />}
      onClose={onClose}
      width="max-w-[760px]"
      scroll
      footerStart={
        diff && (
          <span role="status" className="text-[12.5px] text-ink-muted">
            {diff.changes.length === 0
              ? 'Estruturas iguais.'
              : `${diff.changes.length} ${diff.changes.length === 1 ? 'diferença' : 'diferenças'} · ${diff.same} ${diff.same === 1 ? 'tabela igual' : 'tabelas iguais'}`}
            {truncated && ' · comparou só as 400 primeiras tabelas'}
          </span>
        )
      }
      footer={
        <>
          {diff && base && target && (
            <Button
              variant="outline"
              icon={<Copy size={13} />}
              onClick={() => void copyText(diffText(label(base), label(target), diff), 'Diferenças copiadas')}
            >
              Copiar
            </Button>
          )}
          <Button
            variant="hue"
            icon={busy ? <Loader2 size={13} className="animate-spin" /> : <GitCompareArrows size={13} />}
            disabled={busy || !base || !target || base.id === target.id}
            onClick={() => void compare()}
          >
            Comparar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-end gap-2.5">
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-[12.5px] font-medium">Base (o que deveria estar)</span>
            {picker(baseId, setBaseId, 'Banco base')}
          </label>
          <ArrowRight size={16} className="mb-2.5 flex-none text-ink-faint" />
          <label className="flex min-w-0 flex-1 flex-col gap-1.5">
            <span className="text-[12.5px] font-medium">Alvo (o que vai ser conferido)</span>
            {picker(targetId, setTargetId, 'Banco alvo')}
          </label>
        </div>
        {base && target && base.engine !== target.engine && (
          <p className="text-xs text-warn">
            Motores diferentes: os tipos das colunas costumam ter nomes diferentes e vão aparecer como
            diferença.
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-[13px] text-danger"
          >
            {error}
          </p>
        )}
        {busy && (
          <p className="flex items-center gap-2 text-[13px] text-ink-muted">
            <Loader2 size={13} className="animate-spin" /> Lendo tabelas, colunas e índices dos dois lados…
          </p>
        )}
        {diff && diff.changes.length === 0 && (
          <p className="rounded-lg bg-ok/10 px-3 py-2.5 text-[13px] text-ok">
            Nenhuma diferença: as {diff.same} tabelas têm as mesmas colunas e índices.
          </p>
        )}
        {grouped.length > 0 && (
          <ul aria-label="Diferenças" className="flex flex-col gap-2">
            {grouped.map(([table, list]) => (
              <li key={table} className="rounded-[10px] border border-line bg-surface-1">
                <div className="border-b border-surface-2 px-3 py-1.5 font-mono text-[13px] font-semibold">
                  {table}
                </div>
                <ul className="px-3 py-1.5">
                  {list.map((c, i) => (
                    <li key={i} className="flex gap-2 py-0.5 text-[12.5px]">
                      <span className={cn('w-[130px] flex-none font-medium', TONE[c.kind])}>
                        {CHANGE_LABEL[c.kind]}
                      </span>
                      <span className="min-w-0 font-mono text-xs">
                        {c.name}
                        {c.detail && <span className="text-ink-muted"> · {c.detail}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        {!diff && !busy && !error && base && target && (
          <p className="flex items-center gap-2 text-[12.5px] text-ink-muted">
            <span className={cn('h-2 w-2 rounded-full', ENV_DOT[base.env])} /> {label(base)}
            <ArrowRight size={12} />
            <span className={cn('h-2 w-2 rounded-full', ENV_DOT[target.env])} /> {label(target)}
          </p>
        )}
      </div>
    </Modal>
  )
}
