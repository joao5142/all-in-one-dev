import { useState } from 'react'
import { ShieldAlert } from 'lucide-react'
import { guardrailMarks } from '@shared/assistant'
import { Button } from '@/components/ui/Button'
import type { ChatMessage } from '@/lib/chat'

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

const GUARDRAILS_URL = 'https://openrouter.ai/settings/privacy'

/**
 * O filtro de dados pessoais do OpenRouter (Guardrails, na conta do usuário)
 * trocou partes da conversa por marcas como [REDACTED]. Em português ele confunde
 * palavras comuns com nomes, e o modelo deixa de entender: o aviso fica no topo
 * da conversa, onde dá para ver antes de seguir.
 */
export function GuardrailBanner({ chatId, messages }: { chatId: string; messages: ChatMessage[] }) {
  const [dismissed, setDismissed] = useState<string | null>(null)
  const marks = [...new Set(messages.flatMap((m) => guardrailMarks(m.text)))]
  if (marks.length === 0 || dismissed === chatId) return null
  const filters = marks.map((m) => `“${MARK_LABEL[m] ?? m}”`).join(' e ')
  return (
    <div
      role="note"
      className="flex flex-none items-start gap-2.5 border-b border-warn/40 bg-warn/10 px-6 py-2.5 text-[13px]"
    >
      <ShieldAlert size={16} className="mt-0.5 flex-none text-warn" />
      <p className="min-w-0 flex-1">
        <span className="font-semibold">O filtro de dados pessoais do OpenRouter está ligado.</span>{' '}
        <span className="text-ink-muted">
          Ele trocou partes da conversa por {marks.map((m) => `[${m}]`).join(', ')} antes de chegarem ao
          modelo (nomes, datas e palavras comuns em português), e as respostas saem erradas. Desligue o filtro{' '}
          {filters} em Settings → Privacy → Guardrails. Senhas e chaves continuam protegidas: o app oculta
          antes de enviar.
        </span>
      </p>
      <a
        href={GUARDRAILS_URL}
        target="_blank"
        rel="noreferrer"
        className="flex-none self-center text-xs font-medium text-hue underline underline-offset-2"
      >
        Abrir os Guardrails
      </a>
      <Button
        size="sm"
        variant="ghost"
        className="flex-none self-center"
        onClick={() => setDismissed(chatId)}
      >
        Dispensar
      </Button>
    </div>
  )
}
