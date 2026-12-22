import { useEffect, useState } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  Loader2,
  Pencil,
  RotateCcw,
  CircleSlash,
  ArrowRight,
  TriangleAlert,
  X,
} from 'lucide-react'
import { collapseGuardrailMarks, type AssistantActivity } from '@shared/assistant'
import { Button, IconButton } from '@/components/ui/Button'
import { ACTIVITY_VERB } from '@/lib/chat'
import { ModelText } from '@/components/chat/ModelText'
import { useAssistant, type ChatMessage } from '../assistant-store'
import { useCapabilities } from '../capabilities-store'
import { ProposalCard } from './ProposalCard'

/** Quantas credenciais foram ocultadas (vem no detalhe de cada passo). */
function hiddenCount(activities: AssistantActivity[]): number {
  return activities.reduce((sum, a) => sum + Number(/(\d+) credenc/.exec(a.detail)?.[1] ?? 0), 0)
}

/** A resposta diz que não consegue (para quando o modelo não chama fora_do_alcance). */
const saysOutOfReach = (text: string): boolean =>
  /fora do (meu )?alcance|não (tenho|possuo) (acesso|ferramenta|como)|não (consigo|posso) (rodar|executar|acessar|enviar|instalar|navegar|abrir sites|gerar pdf)/i.test(
    text,
  )

export function Message({
  chatId,
  message,
  pending,
  last,
}: {
  chatId: string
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
  // Cartões e perguntas aparecem como cartões, não na lista de passos (só se deram erro).
  const steps = message.activities.filter(
    (a) => a.kind !== 'scope' && a.kind !== 'ask' && !(a.kind === 'propose' && a.ok),
  )
  const outOfScope = message.activities.find((a) => a.kind === 'scope') ?? null
  const hidden = hiddenCount(message.activities)
  // Até 5 passos ficam à vista; mais que isso, a lista abre no clique (e sempre enquanto responde).
  const stepsOpen = pending || showSteps || steps.length <= 5

  return (
    <div className="flex flex-col gap-3">
      {steps.length > 0 && (
        <div className="flex flex-col gap-1">
          {stepsOpen ? (
            <ul className="flex flex-col gap-0.5 border-l-2 border-line py-0.5 pl-3 text-[13px]">
              {steps.map((a) => (
                <StepLine key={a.id} activity={a} />
              ))}
            </ul>
          ) : (
            <button
              type="button"
              onClick={() => setShowSteps(true)}
              className="flex items-center gap-1 self-start text-xs text-ink-muted hover:text-ink"
            >
              <ChevronRight size={13} />
              {steps.length} passos
              {hidden > 0
                ? ` · ${hidden} ${hidden === 1 ? 'credencial ocultada' : 'credenciais ocultadas'}`
                : ''}
            </button>
          )}
        </div>
      )}
      {message.text && (
        <ModelText
          text={collapseGuardrailMarks(message.text)}
          className="[&_h1]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_pre]:p-3"
        />
      )}
      {message.warnings?.map((w) => (
        <div
          key={w}
          role="note"
          aria-label="Aviso sobre a resposta"
          className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs"
        >
          <TriangleAlert size={14} className="mt-px flex-none text-warn" />
          <span className="min-w-0 flex-1">{w}</span>
        </div>
      ))}
      {message.proposals?.map((card) => (
        <ProposalCard key={card.id} chatId={chatId} card={card} last={last} />
      ))}
      {message.question && !pending && (
        <QuestionButtons chatId={chatId} question={message.question} last={last} />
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
      {!pending && (message.text || last) && !message.error && <ReplyActions message={message} last={last} />}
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

/** Ações da resposta: copiar e, na última, tentar de novo e editar a pergunta. */
function ReplyActions({ message, last }: { message: ChatMessage; last: boolean }) {
  const [copied, setCopied] = useState(false)
  const { retry, editLast } = useAssistant.getState()
  const copy = async () => {
    await navigator.clipboard.writeText(message.text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="flex items-center gap-1 text-xs text-ink-faint">
      {message.text && (
        <IconButton label={copied ? 'Copiado' : 'Copiar resposta'} onClick={() => void copy()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
        </IconButton>
      )}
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
    </div>
  )
}

/** Um passo do assistente: feito, rodando ou recusado, com o resultado em cinza. */
function StepLine({ activity: a }: { activity: AssistantActivity }) {
  return (
    <li className="flex min-w-0 items-center gap-2 py-0.5">
      {a.running ? (
        <Loader2 size={13} className="flex-none animate-spin text-hue" />
      ) : a.ok ? (
        <Check size={13} className="flex-none text-ok" />
      ) : (
        <X size={13} className="flex-none text-danger" />
      )}
      <span className="min-w-0 truncate" title={a.target}>
        {stepLabel(a)}
      </span>
      {a.detail && (
        <span
          className={a.ok ? 'min-w-0 flex-1 truncate text-ink-faint' : 'min-w-0 flex-1 truncate text-danger'}
          title={a.detail}
        >
          {a.detail}
        </span>
      )}
    </li>
  )
}

/** "Horas · atividade de Coopanest · 2026-12-15 a 2026-12-22" já se explica; arquivos ganham o verbo. */
function stepLabel(a: AssistantActivity): string {
  if (/^(Horas|Propostas|Projetos|Snippets|Tarefas|Snippet|Tarefa|Claude Code|Repositório)\b/.test(a.target))
    return a.target
  return `${ACTIVITY_VERB[a.kind] ?? a.kind} ${a.target}`
}

/** Pergunta com opções: cada botão responde por você. Depois de responder, mostra a escolha. */
function QuestionButtons({
  chatId,
  question,
  last,
}: {
  chatId: string
  question: NonNullable<ChatMessage['question']>
  last: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="font-medium">{question.text}</div>
      {question.answered ? (
        <div className="text-xs text-ink-faint">Respondido: {question.answered}</div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {question.options.map((o) => (
            <Button key={o} disabled={!last} onClick={() => void useAssistant.getState().answer(chatId, o)}>
              {o}
            </Button>
          ))}
          <Button
            variant="ghost"
            disabled={!last}
            onClick={() =>
              document.querySelector<HTMLTextAreaElement>('[data-tool="assistant"] textarea')?.focus()
            }
          >
            Outro…
          </Button>
        </div>
      )}
    </div>
  )
}
