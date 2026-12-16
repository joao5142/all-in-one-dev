import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleSlash,
  Eye,
  EyeOff,
  Lock,
  Loader2,
  Play,
  TriangleAlert,
  SendHorizontal,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react'
import { agentReadsData, type SqlConnection } from '@shared/sql'
import { Button, IconButton } from '@/components/ui/Button'
import type { ChatMessage } from '@/lib/chat'
import { ActivityLine } from '@/components/chat/ActivityLine'
import { ModelText } from '@/components/chat/ModelText'
import { useSqlAgent } from '../sql-agent-store'
import { sqlBlocks } from '../sql-ui'

/** Sugestões que servem para qualquer banco. As de dados só aparecem quando o agente pode ler dados. */
const EXAMPLES_SCHEMA = [
  'Quais são as tabelas principais e como elas se relacionam?',
  'Quais tabelas são as maiores e o que cada uma guarda?',
  'Escreva um SELECT que junte as tabelas principais.',
  'Explique o SQL do editor e se ele usa índice.',
]
const EXAMPLES_READ = [
  'Quais são as tabelas principais e como elas se relacionam?',
  'Tem registros órfãos, com chave estrangeira apontando para nada?',
  'Quais colunas estão quase sempre vazias?',
  'Explique o SQL do editor e se ele usa índice.',
]

const NO_MESSAGES: ChatMessage[] = []

const SQL_VERBS: Record<string, string> = {
  list: 'listou',
  read: 'consultou',
  search: 'buscou',
  scope: 'fora do alcance',
  propose: 'propôs',
}

export function AgentPanel({
  conn,
  database,
  editorSql,
  onOpenSql,
  onRunProposal,
  onEditConnection,
}: {
  conn: SqlConnection | null
  database: string
  editorSql: () => string
  onOpenSql: (sql: string) => void
  /** Alteração proposta pelo agente: abre numa aba e roda com prévia. */
  onRunProposal: (sql: string) => void
  onEditConnection: () => void
}) {
  const status = useSqlAgent((s) => s.status)
  const messages = useSqlAgent((s) => (conn ? (s.chats[conn.id] ?? NO_MESSAGES) : NO_MESSAGES))
  const busy = useSqlAgent((s) => s.busy)
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const pending = Boolean(conn && busy === conn.id)

  useLayoutEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  const disabledReason = !status
    ? 'Carregando…'
    : !status.hasKey
      ? 'Defina OPENROUTER_API_KEY no .env (Assistente → Abrir .env).'
      : !conn
        ? 'Abra uma conexão para conversar sobre ela.'
        : conn.agent === 'none'
          ? 'O agente está desligado nesta conexão.'
          : null

  const send = (question: string): void => {
    if (!conn || disabledReason || pending || !question.trim()) return
    void useSqlAgent.getState().send(conn.id, database, question, editorSql())
    setText('')
  }

  return (
    <section aria-label="Agente SQL" className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-none items-center gap-2 border-b border-line px-3 py-2.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-hue-assistant/15 text-hue-assistant">
          <Sparkles size={14} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold">Agente SQL</div>
          <div className="truncate font-mono text-[11px] text-ink-faint" title={status?.model}>
            {status ? status.model.split('/').pop() : '…'}
            {status?.fromEnv ? ' · do .env' : ''}
          </div>
        </div>
        <span
          title="Só provedores com zero retenção de dados (ZDR) e sem uso para treino"
          className="inline-flex items-center gap-1 rounded-full bg-ok/12 px-2 py-0.5 text-[11px] font-medium text-ok"
        >
          <ShieldCheck size={11} /> Sem retenção
        </span>
        {conn && messages.length > 0 && (
          <IconButton
            label="Limpar conversa"
            disabled={pending}
            onClick={() => useSqlAgent.getState().clear(conn.id)}
          >
            <Trash2 size={13} />
          </IconButton>
        )}
      </div>

      {conn && (
        <div className="flex flex-none flex-wrap items-center gap-1.5 border-b border-line px-3 py-2 text-[11.5px] text-ink-muted">
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5">
            <Eye size={11} />{' '}
            {agentReadsData(conn.agent) ? 'lê dados' : conn.agent === 'schema' ? 'só o schema' : 'desligado'}
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5"
            title={
              conn.agent === 'write'
                ? 'O agente propõe alterações; só você roda, com prévia'
                : 'O agente nunca altera o banco'
            }
          >
            <Lock size={11} /> {conn.agent === 'write' ? 'propõe, você aprova' : 'nunca altera'}
          </span>
          {agentReadsData(conn.agent) && conn.masks.length > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5"
              title={conn.masks.join(', ')}
            >
              <EyeOff size={11} /> {conn.masks.length} ocultos
            </span>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={onEditConnection}
            className="text-hue-assistant underline underline-offset-2"
          ></button>
        </div>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 text-[13px]">
        {messages.length === 0 ? (
          <div className="flex flex-col gap-3 text-ink-muted">
            <p>
              Pergunte sobre este banco: ele lê o schema, roda SELECT com limite e explica planos. Nunca
              altera nada, e senha e colunas ocultas não chegam até ele.
            </p>
            {!disabledReason &&
              (conn && agentReadsData(conn.agent) ? EXAMPLES_READ : EXAMPLES_SCHEMA).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setText(q)}
                  className="rounded-lg border border-line px-3 py-2 text-left text-ink hover:bg-surface-2"
                >
                  {q}
                </button>
              ))}
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messages.map((m, i) => (
              <AgentMessage
                key={m.id}
                message={m}
                pending={pending && i === messages.length - 1}
                onOpenSql={onOpenSql}
                onRunProposal={onRunProposal}
              />
            ))}
          </div>
        )}
        <div ref={end} />
      </div>

      <form
        className="m-3 mt-0 flex flex-none items-end gap-2 rounded-xl border border-line bg-surface-1 p-2 focus-within:border-ink-faint"
        onSubmit={(e) => {
          e.preventDefault()
          send(text)
        }}
      >
        <textarea
          rows={2}
          aria-label="Pergunta para o agente SQL"
          value={text}
          disabled={Boolean(disabledReason)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send(text)
            }
          }}
          placeholder={disabledReason ?? 'Pergunte sobre o banco…'}
          className="min-w-0 flex-1 resize-none bg-transparent px-1 py-1 outline-hidden placeholder:text-ink-faint"
        />
        {pending ? (
          <Button size="sm" icon={<Square size={11} />} onClick={() => useSqlAgent.getState().stop()}>
            Parar
          </Button>
        ) : (
          <Button
            size="sm"
            type="submit"
            variant="primary"
            aria-label="Enviar"
            icon={<SendHorizontal size={13} />}
            disabled={Boolean(disabledReason) || !text.trim()}
          />
        )}
      </form>
    </section>
  )
}

function AgentMessage({
  message,
  pending,
  onOpenSql,
  onRunProposal,
}: {
  message: ChatMessage
  pending: boolean
  onOpenSql: (sql: string) => void
  onRunProposal: (sql: string) => void
}) {
  const [showSteps, setShowSteps] = useState(false)
  useEffect(() => {
    if (!pending) setShowSteps(false)
  }, [pending])
  if (message.role === 'user')
    return (
      <div className="max-w-[90%] self-end whitespace-pre-wrap rounded-xl rounded-br-sm bg-hue-assistant/12 px-3 py-2">
        {message.text}
      </div>
    )

  const steps = message.activities.filter((a) => a.kind !== 'scope')
  const proposals = message.activities.filter((a) => a.kind === 'propose' && a.ok && !a.running && a.sql)
  const outOfScope = message.activities.find((a) => a.kind === 'scope')
  const blocks = pending ? [] : sqlBlocks(message.text)
  const open = pending || showSteps
  const queries = steps.filter((a) => a.sql).length

  return (
    <div className="flex flex-col gap-2.5">
      {steps.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-[10px] border border-line bg-surface-1 px-3 py-2">
          <button
            type="button"
            aria-expanded={open}
            disabled={pending}
            onClick={() => setShowSteps(!showSteps)}
            className="flex items-center gap-1.5 self-start text-xs text-ink-muted hover:text-ink"
          >
            {pending ? (
              <Loader2 size={12} className="animate-spin text-hue-assistant" />
            ) : (
              <CircleCheck size={13} className="text-ok" />
            )}
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            {steps.length} {steps.length === 1 ? 'passo' : 'passos'}
            {queries > 0 && ` · ${queries} ${queries === 1 ? 'consulta' : 'consultas'}`}
          </button>
          {open && (
            <ul className="flex flex-col gap-1.5 border-t border-surface-2 pt-2 text-xs">
              {steps.map((a) => (
                <ActivityLine key={a.id} activity={a} verbs={SQL_VERBS} onOpenSql={onOpenSql} />
              ))}
            </ul>
          )}
        </div>
      )}
      {message.text && <ModelText text={message.text} className="[&_pre]:p-2.5 [&_table]:text-xs" />}
      {blocks.map((sql, i) => (
        <Button
          key={i}
          size="sm"
          variant="outline"
          className="self-start"
          icon={<ArrowUpRight size={12} />}
          onClick={() => onOpenSql(sql)}
        >
          Abrir {blocks.length > 1 ? `SQL ${i + 1}` : 'SQL'} no editor
        </Button>
      ))}
      {!pending &&
        proposals.map((p) => (
          <div
            key={p.id}
            aria-label="Alteração proposta"
            className="flex flex-col gap-2 rounded-[10px] border border-warn/40 bg-warn/5 px-3 py-2.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-warn">
              <TriangleAlert size={13} /> Alteração proposta · não foi executada
            </div>
            <div className="text-xs text-ink-muted">{p.target}</div>
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md bg-surface-2 px-2.5 py-2 font-mono text-[11.5px]">
              {p.sql}
            </pre>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="hue" icon={<Play size={12} />} onClick={() => onRunProposal(p.sql!)}>
                Revisar e rodar com prévia
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<ArrowUpRight size={12} />}
                onClick={() => onOpenSql(p.sql!)}
              >
                Só abrir no editor
              </Button>
            </div>
            <div className="text-[11px] text-ink-faint">{p.detail}</div>
          </div>
        ))}
      {!pending && outOfScope && (
        <div className="flex items-center gap-2 rounded-lg border border-line bg-surface-1 px-2.5 py-2 text-xs">
          <CircleSlash size={13} className="flex-none text-hue" />
          <span className="min-w-0 flex-1">{outOfScope.detail || 'Fora do alcance do agente SQL.'}</span>
        </div>
      )}
      {pending && !message.text && (
        <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
          <Loader2 size={12} className="animate-spin" /> pensando…
        </span>
      )}
      {message.error && (
        <div
          role="alert"
          className="rounded-lg border border-danger/40 bg-danger/10 px-2.5 py-2 text-xs text-danger"
        >
          {message.error}
        </div>
      )}
    </div>
  )
}
