import { useEffect, useMemo, useState } from 'react'
import { ArrowUpRight, Copy, Search, Trash2 } from 'lucide-react'
import { ENV_LABEL, type HistoryKind, type HistoryOutcome, type SqlHistoryEntry } from '@shared/sql'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { ENV_DOT, ENV_PILL } from '../sql-ui'

type Filter = 'tudo' | 'alteracoes' | 'agente' | 'producao' | 'eventos'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'tudo', label: 'Tudo' },
  { id: 'alteracoes', label: 'Só alterações' },
  { id: 'agente', label: 'Agente' },
  { id: 'producao', label: 'Produção' },
  { id: 'eventos', label: 'Conexões e cadeado' },
]

const KIND_LABEL: Record<HistoryKind, string> = {
  leitura: 'leitura',
  alteracao: 'alteração',
  estrutura: 'estrutura',
  pergunta: 'pergunta',
  conexao: 'conexão',
  cadeado: 'cadeado',
}

const OUTCOME_TONE: Record<HistoryOutcome, string> = {
  ok: 'text-ink-muted',
  erro: 'text-danger',
  recusada: 'text-danger',
  cancelada: 'text-ink-faint',
  pendente: 'text-warn',
  confirmada: 'text-hue',
  desfeita: 'text-ink-faint',
  expirou: 'text-ink-faint',
}

const hhmm = (at: number): string =>
  new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
const day = (at: number): string => {
  const d = new Date(at)
  const today = new Date()
  const y = new Date(Date.now() - 86_400_000)
  if (d.toDateString() === today.toDateString()) return 'Hoje'
  if (d.toDateString() === y.toDateString()) return 'Ontem'
  return d.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
}

const summary = (e: SqlHistoryEntry): string => (e.sql ? e.sql.replace(/\s+/g, ' ').trim() : (e.note ?? ''))

/** Tudo o que rodou no cliente SQL (você e o agente), sem os resultados. Só neste computador. */
export function HistoryDialog({
  currentConn,
  onClose,
  onOpenSql,
}: {
  currentConn: string | null
  onClose: () => void
  onOpenSql: (connId: string, sql: string, database: string) => void
}) {
  const [entries, setEntries] = useState<SqlHistoryEntry[] | null>(null)
  const [filter, setFilter] = useState<Filter>('tudo')
  const [onlyConn, setOnlyConn] = useState(Boolean(currentConn))
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const t = setTimeout(() => {
      api.sql
        .history({
          connId: onlyConn ? currentConn : null,
          who: filter === 'agente' ? 'agente' : null,
          kinds:
            filter === 'alteracoes'
              ? ['alteracao', 'estrutura']
              : filter === 'eventos'
                ? ['conexao', 'cadeado']
                : null,
          query,
          limit: 1000,
        })
        .then((list) => alive && setEntries(list))
        .catch((err) => toast.error(errorMessage(err)))
    }, 150)
    return () => {
      alive = false
      clearTimeout(t)
    }
  }, [filter, onlyConn, currentConn, query])

  const shown = useMemo(
    () => (entries ?? []).filter((e) => filter !== 'producao' || e.env === 'prod'),
    [entries, filter],
  )
  const current = shown.find((e) => e.id === selected) ?? null
  const groups = useMemo(() => {
    const map = new Map<string, SqlHistoryEntry[]>()
    for (const e of shown) map.set(day(e.at), [...(map.get(day(e.at)) ?? []), e])
    return [...map.entries()]
  }, [shown])

  const clear = async () => {
    const ok = await confirm({
      title: 'Limpar histórico',
      message: 'Apagar todo o histórico do SQL deste computador? Não dá para desfazer.',
      confirmLabel: 'Apagar',
      danger: true,
    })
    if (!ok) return
    await api.sql.clearHistory()
    setEntries([])
    setSelected(null)
  }

  return (
    <Modal
      title="Histórico do SQL"
      onClose={onClose}
      width="max-w-[1180px]"
      footer={
        <>
          <span className="mr-auto self-center text-xs text-ink-faint">
            Só neste computador, sem os resultados. Guarda as 5.000 ações mais recentes.
          </span>
          <Button variant="danger" icon={<Trash2 size={13} />} onClick={() => void clear()}>
            Limpar
          </Button>
          <Button onClick={onClose}>Fechar</Button>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
          <input
            aria-label="Buscar no histórico"
            placeholder="Buscar SQL, tabela, pergunta…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-8 w-64 rounded-lg border border-line bg-surface-2 pl-8 pr-2 text-[13px] outline-hidden focus:border-ink-faint"
          />
        </label>
        <div role="radiogroup" aria-label="Filtro" className="flex gap-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                'h-7 rounded-full px-2.5 text-xs font-medium',
                filter === f.id ? 'bg-surface-3 text-ink' : 'text-ink-muted hover:bg-surface-2',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        {currentConn && (
          <label className="flex items-center gap-2 text-xs text-ink-muted">
            <input type="checkbox" checked={onlyConn} onChange={(e) => setOnlyConn(e.target.checked)} />
            Só a conexão aberta
          </label>
        )}
      </div>

      <div className="flex h-[62vh] min-h-0 gap-0 overflow-hidden rounded-xl border border-line">
        <div className="min-w-0 flex-1 overflow-y-auto">
          {entries === null ? (
            <p className="p-4 text-[13px] text-ink-faint">Carregando…</p>
          ) : shown.length === 0 ? (
            <p className="p-4 text-[13px] text-ink-faint">Nada por aqui.</p>
          ) : (
            <table
              aria-label="Histórico"
              className="w-full table-fixed border-separate border-spacing-0 text-[13px]"
            >
              <colgroup>
                <col className="w-16" />
                <col className="w-[84px]" />
                <col className="w-[150px]" />
                <col className="w-[88px]" />
                <col />
                <col className="w-16" />
                <col className="w-[92px]" />
              </colgroup>
              <thead className="sticky top-0 z-1 bg-surface-1">
                <tr className="text-left text-xs text-ink-faint">
                  {['Hora', 'Quem', 'Conexão', 'Tipo', 'SQL / evento', 'Linhas', 'Situação'].map((h) => (
                    <th
                      key={h}
                      scope="col"
                      className={cn(
                        'border-b border-line px-3 py-2 font-semibold',
                        h === 'Linhas' && 'text-right',
                      )}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              {groups.map(([label, list]) => (
                <tbody key={label}>
                  <tr>
                    <td colSpan={7} className="bg-bg px-3 pb-1 pt-3 text-xs font-semibold text-ink-faint">
                      {label}
                    </td>
                  </tr>
                  {list.map((e) => (
                    <tr
                      key={e.id}
                      aria-selected={e.id === selected}
                      onClick={() => setSelected(e.id)}
                      className={cn(
                        'cursor-pointer',
                        e.id === selected ? 'bg-hue/10' : 'hover:bg-surface-2/60',
                      )}
                    >
                      <td className="whitespace-nowrap border-b border-line/60 px-3 py-1.5 font-mono text-xs text-ink-muted">
                        {hhmm(e.at)}
                      </td>
                      <td className="whitespace-nowrap border-b border-line/60 px-3 py-1.5">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className={cn(
                              'h-1.5 w-1.5 rounded-full',
                              e.who === 'agente' ? 'bg-hue' : 'bg-ink-faint',
                            )}
                          />
                          {e.who === 'agente' ? 'Agente' : 'Você'}
                        </span>
                      </td>
                      <td className="border-b border-line/60 px-3 py-1.5">
                        <span
                          className="flex min-w-0 items-center gap-1.5"
                          title={`${e.connLabel} · ${e.database}`}
                        >
                          <span className={cn('h-2 w-2 flex-none rounded-full', ENV_DOT[e.env])} />
                          <span className="truncate">{e.connLabel.split(' · ')[0]}</span>
                        </span>
                      </td>
                      <td className="whitespace-nowrap border-b border-line/60 px-3 py-1.5 text-ink-muted">
                        {KIND_LABEL[e.kind]}
                      </td>
                      <td className="truncate border-b border-line/60 px-3 py-1.5">
                        <span className={e.sql ? 'font-mono text-xs' : 'text-ink-muted'}>{summary(e)}</span>
                      </td>
                      <td className="border-b border-line/60 px-3 py-1.5 text-right font-mono text-xs">
                        {e.rows ?? '—'}
                      </td>
                      <td
                        className={cn(
                          'whitespace-nowrap border-b border-line/60 px-3 py-1.5 text-xs font-semibold',
                          OUTCOME_TONE[e.outcome],
                        )}
                      >
                        {e.outcome}
                      </td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          )}
        </div>
        {current && (
          <aside
            aria-label="Detalhe"
            className="flex w-[340px] flex-none flex-col gap-3 overflow-y-auto border-l border-line p-4 text-[13px]"
          >
            <div className="flex flex-wrap items-center gap-2">
              <b>
                {hhmm(current.at)} · {current.who === 'agente' ? 'Agente' : 'Você'}
              </b>
              <span className={cn('rounded-full px-2 py-0.5 text-xs font-semibold', ENV_PILL[current.env])}>
                {ENV_LABEL[current.env]}
              </span>
              <span className={cn('text-xs font-semibold', OUTCOME_TONE[current.outcome])}>
                {current.outcome}
              </span>
            </div>
            <div className="text-xs text-ink-muted">
              {current.connLabel} · <span className="font-mono">{current.database}</span>
              <br />
              {new Date(current.at).toLocaleString('pt-BR')}
              {current.ms !== null && ` · ${current.ms} ms`}
              {current.rows !== null &&
                ` · ${current.rows} ${current.kind === 'leitura' ? (current.rows === 1 ? 'linha' : 'linhas') : current.rows === 1 ? 'linha alterada' : 'linhas alteradas'}`}
            </div>
            {current.note && <p className="whitespace-pre-wrap">{current.note}</p>}
            {current.sql && (
              <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-bg p-2.5 font-mono text-xs">
                {current.sql}
              </pre>
            )}
            {current.error && (
              <p className="rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-2 text-xs text-danger">
                {current.error}
              </p>
            )}
            {current.sql && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  icon={<ArrowUpRight size={12} />}
                  onClick={() => onOpenSql(current.connId, current.sql!, current.database)}
                >
                  Abrir no editor
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Copy size={12} />}
                  onClick={() => void copyText(current.sql!, 'SQL copiado')}
                >
                  Copiar
                </Button>
              </div>
            )}
          </aside>
        )}
      </div>
    </Modal>
  )
}
