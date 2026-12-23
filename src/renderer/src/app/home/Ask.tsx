import { useState } from 'react'
import { SendHorizontal } from 'lucide-react'
import { useAssistant } from '@/features/assistant'
import { useNav } from '../nav-store'
import { Section } from './Section'

/** Pergunta rápida: abre uma conversa nova no Assistente e já envia. */
export function Ask() {
  const [text, setText] = useState('')
  const go = useNav((s) => s.go)
  return (
    <Section title="Perguntar ao assistente">
      <form
        className="flex h-11 items-center gap-2 rounded-[10px] border border-line bg-surface-1 pl-3.5 pr-1.5 focus-within:border-ink-faint"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          const assistant = useAssistant.getState()
          assistant.newChat()
          void assistant.send(text)
          setText('')
          go('assistant')
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label="Pergunta ao assistente"
          placeholder="O que eu fiz nesta semana?"
          className="h-full min-w-0 flex-1 bg-transparent text-[13px] outline-hidden placeholder:text-ink-muted"
        />
        <button
          type="submit"
          aria-label="Enviar"
          className="flex h-8 w-8 flex-none items-center justify-center rounded-md text-hue-assistant hover:bg-surface-2"
        >
          <SendHorizontal size={16} />
        </button>
      </form>
    </Section>
  )
}
