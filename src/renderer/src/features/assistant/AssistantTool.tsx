import { useEffect } from 'react'
import { KeyRound, Plus, ArrowDown, CircleHelp, Check, ChevronDown } from 'lucide-react'
import { openContextMenu } from '@/components/ui/context-menu'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { openSettings } from '@/app/settings-nav'
import { useAssistant } from './assistant-store'
import { CapabilitiesModal } from './CapabilitiesModal'
import { useCapabilities } from './capabilities-store'
import { Message } from './components/Message'
import { Composer } from './components/Composer'
import { ChatList } from './components/ChatList'
import { Welcome } from './components/Welcome'
import { GuardrailBanner } from './components/GuardrailBanner'
import { useStickToEnd } from './useStickToEnd'

/**
 * Assistente. No cabeçalho, só a troca de modelo; os passos de cada resposta
 * aparecem numa lista curta e cada alteração proposta vira um cartão.
 * Configurações (modelo, chave, pastas, "Nunca ler") ficam em Ajustes.
 */
/** Modelos sempre à mão no menu (os já usados aparecem antes). Outros: Ajustes. */
const SUGGESTED_MODELS = ['google/gemini-2.5-flash', 'google/gemini-2.5-flash-lite']

export function AssistantTool() {
  const status = useAssistant((s) => s.status)
  const chats = useAssistant((s) => s.chats)
  const currentId = useAssistant((s) => s.currentId)
  const busyId = useAssistant((s) => s.busyId)
  const recentModels = useAssistant((s) => s.recentModels)

  useEffect(() => {
    void useAssistant.getState().loadStatus()
  }, [])

  const chat = chats.find((c) => c.id === currentId) ?? null
  const busy = busyId !== null && busyId === chat?.id
  const { scrollerRef, contentRef, atEnd, toEnd } = useStickToEnd(
    chat?.id ?? null,
    chat?.messages.length ?? 0,
  )
  const model = status ? (status.modelFromEnv ?? status.settings.model) : null
  const pickModel = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!status) return
    const rect = e.currentTarget.getBoundingClientRect()
    const options = [...new Set([status.settings.model, ...recentModels, ...SUGGESTED_MODELS])]
    openContextMenu({ clientX: rect.left, clientY: rect.bottom + 4, preventDefault: () => undefined }, [
      ...options.map((id) => ({
        label: id,
        icon: id === status.settings.model ? <Check size={14} /> : <span className="w-3.5" />,
        onSelect: () => void useAssistant.getState().saveSettings({ model: id }),
      })),
      'separator' as const,
      { label: 'Outro modelo…', onSelect: () => openSettings('assistente') },
    ])
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Assistente"
        context={
          model && (
            <button
              type="button"
              onClick={pickModel}
              disabled={Boolean(status?.modelFromEnv)}
              title={
                status?.modelFromEnv
                  ? 'Definido no .env (OPENROUTER_ASSISTANT_MODEL)'
                  : 'Trocar o modelo desta e das próximas conversas'
              }
              className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line px-2.5 text-xs hover:border-ink-faint disabled:opacity-70"
            >
              <span className="text-ink-faint">Modelo</span>
              <span>{model.split('/').pop()}</span>
              {!status?.modelFromEnv && <ChevronDown size={13} className="text-ink-muted" />}
            </button>
          )
        }
        actions={
          <Button
            variant="primary"
            icon={<Plus size={14} />}
            onClick={() => useAssistant.getState().newChat()}
          >
            Nova conversa
          </Button>
        }
        menu={[
          {
            label: 'O que ele faz',
            icon: <CircleHelp size={14} />,
            onSelect: () => useCapabilities.getState().show(),
          },
          { label: 'Ajustes do assistente', onSelect: () => openSettings('assistente') },
          {
            label: 'Abrir .env',
            icon: <KeyRound size={14} />,
            onSelect: () => void useAssistant.getState().openEnvFile(),
          },
        ]}
      />
      <div className="flex min-h-0 flex-1">
        <ChatList chats={chats} currentId={chat?.id ?? null} />
        <div className="flex min-w-0 flex-1 flex-col">
          {chat && <GuardrailBanner chatId={chat.id} messages={chat.messages} />}
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
              {chat ? (
                <div ref={contentRef} className="mx-auto flex max-w-3xl flex-col gap-5">
                  {chat.messages.map((m, i) => (
                    <Message
                      key={m.id}
                      chatId={chat.id}
                      message={m}
                      pending={busy && i === chat.messages.length - 1}
                      last={!busy && busyId === null && i === chat.messages.length - 1}
                    />
                  ))}
                </div>
              ) : (
                <Welcome hasKey={status?.hasKey ?? true} />
              )}
            </div>
            {chat && !atEnd && (
              <button
                type="button"
                onClick={toEnd}
                className="absolute bottom-3 left-1/2 flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-surface-1 px-3 text-xs font-medium shadow-lg hover:border-ink-faint"
              >
                <ArrowDown size={13} />
                {busy ? 'Acompanhar a resposta' : 'Ir para o fim'}
              </button>
            )}
          </div>
          <Composer busy={busyId !== null} disabled={status !== null && !status.hasKey} />
        </div>
      </div>
      <CapabilitiesModal />
    </div>
  )
}
