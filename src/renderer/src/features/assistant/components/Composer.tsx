import { useEffect, useRef } from 'react'
import { SendHorizontal, Square, CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useAssistant } from '../assistant-store'
import { useCapabilities } from '../capabilities-store'

export function Composer({ busy, disabled }: { busy: boolean; disabled: boolean }) {
  const text = useAssistant((s) => s.draft)
  const setText = useAssistant((s) => s.setDraft)
  const ref = useRef<HTMLTextAreaElement>(null)

  // Outra tela deixou uma pergunta pronta: foca para o usuário revisar e enviar.
  useEffect(() => {
    if (text) ref.current?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao chegar um rascunho de fora
  }, [])

  const submit = () => {
    if (busy || disabled || !text.trim()) return
    void useAssistant.getState().send(text)
    setText('')
  }
  return (
    <div className="px-6 pb-5 pt-2">
      <form
        className="mx-auto flex max-w-3xl items-end gap-2 rounded-xl border border-line bg-surface-1 p-2 focus-within:border-ink-faint"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <textarea
          ref={ref}
          rows={2}
          aria-label="Pergunta"
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={
            disabled
              ? 'Defina a chave do OpenRouter no .env para começar.'
              : 'Pergunte sobre suas notas, horas e repositórios…'
          }
          className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 outline-hidden placeholder:text-ink-faint"
        />
        {busy ? (
          <Button icon={<Square size={12} />} onClick={() => useAssistant.getState().stop()}>
            Parar
          </Button>
        ) : (
          <Button
            type="submit"
            variant="primary"
            icon={<SendHorizontal size={14} />}
            disabled={disabled || !text.trim()}
          >
            Enviar
          </Button>
        )}
      </form>
      <p className="mx-auto flex max-w-3xl items-center gap-3 pt-1.5 text-xs text-ink-faint">
        <span className="flex-1">Enter envia, Shift+Enter quebra a linha.</span>
        <button
          type="button"
          onClick={() => useCapabilities.getState().show()}
          className="inline-flex items-center gap-1 text-ink-muted hover:text-ink"
        >
          <CircleHelp size={12} /> O que ele faz
        </button>
      </p>
    </div>
  )
}
