import { useEffect, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Pencil,
  ShieldAlert,
  RotateCcw,
  CircleSlash,
  ArrowRight,
} from 'lucide-react'
import {
  WRITE_KINDS,
  collapseGuardrailMarks,
  guardrailMarks,
  type AssistantActivity,
} from '@shared/assistant'
import { Button, IconButton } from '@/components/ui/Button'
import { SectionLabel } from '@/components/ui/Status'
import { ActivityLine } from '@/components/chat/ActivityLine'
import { ACTIVITY_VERB } from '@/lib/chat'
import { ModelText } from '@/components/chat/ModelText'
import { useAssistant, type ChatMessage } from '../assistant-store'
import { useCapabilities } from '../capabilities-store'

/** Quantas credenciais foram ocultadas (vem no detalhe de cada passo). */
function hiddenCount(activities: AssistantActivity[]): number {
  return activities.reduce((sum, a) => sum + Number(/(\d+) credenc/.exec(a.detail)?.[1] ?? 0), 0)
}

/** O assistente terminou pedindo confirmação ("posso gravar?", "deseja que eu lance?"). */
const asksConfirmation = (text: string): boolean =>
  /\?\s*$/.test(text.trim()) &&
  /(confirm|gravar|grave|lançar|lance|registr|posso|deseja|quer que|prosseguir|seguir)/i.test(
    text.slice(-400),
  )

/** A resposta diz que não consegue (para quando o modelo não chama fora_do_alcance). */
const saysOutOfReach = (text: string): boolean =>
  /fora do (meu )?alcance|não (tenho|possuo) (acesso|ferramenta|como)|não (consigo|posso) (rodar|executar|acessar|enviar|instalar|navegar|abrir sites|gerar pdf)/i.test(
    text,
  )

/** A resposta diz que gravou/criou algo, mas nenhuma alteração foi feita de fato nesta resposta. */
const claimsWriteWithoutDoing = (message: ChatMessage): boolean =>
  /\b(registrei|gravei|lancei|lançei|adicionei|criei|salvei|atualizei|editei|apaguei|foram (registrad|gravad|lançad|criad|salv))/i.test(
    message.text,
  ) && !message.activities.some((a) => a.ok && !a.running && WRITE_KINDS.includes(a.kind))

export function Message({
  message,
  pending,
  last,
}: {
  message: ChatMessage
  pending: boolean
  last: boolean
}) {
  const [showSteps, setShowSteps] = useState(false)
  if (message.role === 'user') {
    return (
      <div className="max-w-[80%] self-end whitespace-pre-wrap rounded-xl bg-surface-2 px-3.5 py-2.5 [overflow-wrap:anywhere]">
        {collapseGuardrailMarks(message.text)}
      </div>
    )
  }
  const finished = message.activities.filter((a) => !a.running)
  const done = finished.filter((a) => a.ok)
  const changes = done.filter((a) => WRITE_KINDS.includes(a.kind))
  const refused = finished.filter((a) => !a.ok).length
  const sources = new Set(
    done.filter((a) => !WRITE_KINDS.includes(a.kind) && a.kind !== 'scope').map((a) => a.target),
  ).size
  const outOfScope = message.activities.find((a) => a.kind === 'scope') ?? null
  const hidden = hiddenCount(message.activities)
  const summary = [
    sources > 0 && `consultou ${sources} ${sources === 1 ? 'fonte' : 'fontes'}`,
    hidden > 0 && `ocultou ${hidden} ${hidden === 1 ? 'credencial' : 'credenciais'}`,
    refused > 0 && `${refused} ${refused === 1 ? 'acesso recusado' : 'acessos recusados'}`,
  ].filter(Boolean)
  // Enquanto responde, os passos ficam abertos para acompanhar.
  const stepsOpen = pending || showSteps

  return (
    <div className="flex flex-col gap-3">
      {message.activities.some((a) => a.kind !== 'scope') && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => setShowSteps(!showSteps)}
            aria-expanded={stepsOpen}
            disabled={pending}
            className="flex items-center gap-1 self-start text-xs text-ink-muted hover:text-ink"
          >
            {stepsOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {summary.length > 0
              ? summary.join(' · ')
              : `${message.activities.length} ${message.activities.length === 1 ? 'passo' : 'passos'}`}
          </button>
          {stepsOpen && (
            <ul className="flex flex-col gap-1 rounded-lg bg-surface-1 px-3 py-2.5 font-mono text-xs">
              {message.activities.map((a) => (
                <ActivityLine key={a.id} activity={a} />
              ))}
            </ul>
          )}
        </div>
      )}
      {message.text && (
        <ModelText
          text={collapseGuardrailMarks(message.text)}
          className="[&_h1]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_pre]:p-3"
        />
      )}
      {changes.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-line p-3">
          <SectionLabel>
            {changes.length} {changes.length === 1 ? 'alteração' : 'alterações'}
          </SectionLabel>
          {changes.map((a) => (
            <div key={a.id} className="flex min-w-0 items-baseline gap-2.5">
              <span className="flex-none text-xs text-warn">{ACTIVITY_VERB[a.kind]}</span>
              <span className="min-w-0 truncate font-mono text-xs" title={a.target}>
                {a.target}
              </span>
            </div>
          ))}
        </div>
      )}
      {!pending && (outOfScope || saysOutOfReach(message.text)) && (
        <div className="flex items-center gap-3 rounded-xl border border-line bg-surface-1 py-2.5 pl-2.5 pr-3">
          <span className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-hue/15 text-hue">
            <CircleSlash size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-medium">Fora do alcance do assistente</div>
            <div className="truncate text-xs text-ink-faint">
              {outOfScope?.detail || 'Veja o que ele faz e em que tela fazer o resto.'}
            </div>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => useCapabilities.getState().show(outOfScope?.target ?? null)}
          >
            Ver o que ele faz
            <ArrowRight size={12} />
          </Button>
        </div>
      )}
      {pending && <Progress message={message} />}
      {!pending && <GuardrailNotice text={message.text} />}
      {message.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2"
        >
          <span className="min-w-0 flex-1 text-danger">{message.error}</span>
          {last && (
            <>
              <Button
                size="sm"
                icon={<RotateCcw size={13} />}
                onClick={() => void useAssistant.getState().retry()}
              >
                Tentar de novo
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon={<Pencil size={13} />}
                onClick={() => useAssistant.getState().editLast()}
              >
                Editar pergunta
              </Button>
            </>
          )}
        </div>
      )}
      {!pending && claimsWriteWithoutDoing(message) && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2"
        >
          <span className="min-w-0 flex-1 text-warn">
            A resposta diz que gravou, mas nenhuma alteração foi feita: nada foi salvo.
          </span>
          {last && (
            <Button
              size="sm"
              variant="primary"
              onClick={() =>
                void useAssistant
                  .getState()
                  .send(
                    'Você disse que gravou, mas não chamou nenhuma ferramenta e nada foi salvo. Grave agora de verdade (para as Horas, todos os dias numa chamada de horas_adicionar_dias) e me diga o resultado.',
                  )
              }
            >
              Gravar de verdade
            </Button>
          )}
        </div>
      )}
      {!pending && (message.text || message.usage) && !message.error && (
        <ReplyActions message={message} last={last} />
      )}
    </div>
  )
}

const MARK_LABEL: Record<string, string> = {
  PERSON_NAME: 'Person name',
  ADDRESS: 'Address',
  EMAIL: 'Email',
  PHONE: 'Phone',
  IP_ADDRESS: 'IP address',
  SSN: 'SSN',
  CREDIT_CARD: 'Credit card',
  REDACTED: 'PII',
}

/**
 * O filtro de dados pessoais do OpenRouter (Guardrails, na conta do usuário) trocou
 * partes do texto por marcas como [PERSON_NAME]. Em português ele confunde palavras
 * comuns com nomes, e o modelo deixa de entender a pergunta: avisa e diz onde desligar.
 */
function GuardrailNotice({ text }: { text: string }) {
  const marks = guardrailMarks(text)
  if (marks.length === 0) return null
  const filters = marks.map((m) => `“${MARK_LABEL[m] ?? m}”`).join(' e ')
  return (
    <div
      role="note"
      className="flex gap-2.5 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2.5 text-[13px]"
    >
      <ShieldAlert size={16} className="mt-0.5 flex-none text-warn" />
      <div className="flex min-w-0 flex-col gap-1.5">
        <p>
          O OpenRouter trocou partes do texto por {marks.map((m) => `[${m}]`).join(', ')}. É o filtro de dados
          pessoais (Guardrails) da sua conta: em português ele confunde palavras comuns com nomes (como
          “dezembro” ou o nome do cliente), e o modelo deixa de entender o que você pediu.
        </p>
        <p className="text-ink-muted">
          Desligue o filtro {filters} no OpenRouter (Settings → Privacy → Guardrails, ou Workspaces → Default
          → Guardrails). Senhas, chaves e tokens continuam protegidos: o app oculta antes de enviar.
        </p>
        <a
          href="https://openrouter.ai/settings/privacy"
          target="_blank"
          rel="noreferrer"
          className="self-start text-xs font-medium text-hue underline underline-offset-2"
        >
          Abrir os Guardrails do OpenRouter
        </a>
      </div>
    </div>
  )
}

/** O que está acontecendo agora: o passo em andamento (ou "pensando") e há quanto tempo. */
function Progress({ message }: { message: ChatMessage }) {
  const [started] = useState(() => Date.now())
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const running = [...message.activities].reverse().find((a) => a.running)
  const seconds = Math.floor((Date.now() - started) / 1000)
  const label = running
    ? running.target
    : message.text
      ? 'Escrevendo…'
      : message.activities.length > 0
        ? 'Analisando o que leu…'
        : 'Pensando…'
  return (
    <div className="flex items-center gap-2 text-xs text-ink-muted" aria-live="polite">
      <Loader2 size={13} className="animate-spin" />
      <span className="min-w-0 truncate">{label}</span>
      <span className="text-ink-faint">{seconds}s</span>
      <span className="flex-1" />
      <button
        type="button"
        onClick={() => useAssistant.getState().stop()}
        className="text-ink-faint underline-offset-2 hover:text-ink hover:underline"
      >
        Parar
      </button>
    </div>
  )
}

/** Ações da resposta: copiar, e na última também tentar de novo, editar e responder rápido. */
function ReplyActions({ message, last }: { message: ChatMessage; last: boolean }) {
  const [copied, setCopied] = useState(false)
  const { send, retry, editLast, setDraft } = useAssistant.getState()
  const copy = async () => {
    await navigator.clipboard.writeText(message.text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }
  const confirmQuestion = last && asksConfirmation(message.text)

  return (
    <div className="flex flex-col gap-2">
      {confirmQuestion && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={<Check size={13} />}
            onClick={() => void send('Sim, pode seguir.')}
          >
            Sim, pode seguir
          </Button>
          <Button size="sm" onClick={() => setDraft('Antes, ajuste: ')}>
            Ajustar antes
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void send('Não, pode deixar.')}>
            Não
          </Button>
        </div>
      )}
      <div className="flex items-center gap-1 text-xs text-ink-faint">
        <IconButton
          label={copied ? 'Copiado' : 'Copiar resposta'}
          onClick={() => void copy()}
          disabled={!message.text}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </IconButton>
        {last && (
          <>
            <IconButton label="Tentar de novo" onClick={() => void retry()}>
              <RotateCcw size={13} />
            </IconButton>
            <IconButton label="Editar a pergunta" onClick={() => editLast()}>
              <Pencil size={13} />
            </IconButton>
          </>
        )}
        {message.usage && (message.usage.inputTokens !== null || message.usage.outputTokens !== null) && (
          <span className="pl-1">
            {message.usage.inputTokens ?? '?'} + {message.usage.outputTokens ?? '?'} tokens
          </span>
        )}
      </div>
    </div>
  )
}
