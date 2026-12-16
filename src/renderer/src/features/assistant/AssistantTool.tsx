import { useEffect } from 'react'
import { KeyRound, Plus, ArrowDown, CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { openSettings } from '@/app/settings-nav'
import { useAssistant } from './assistant-store'
import { CapabilitiesModal } from './CapabilitiesModal'
import { useCapabilities } from './capabilities-store'
import { Message } from './components/Message'
import { Composer } from './components/Composer'
import { ChatList } from './components/ChatList'
import { Welcome, Chip } from './components/Welcome'
import { useStickToEnd } from './useStickToEnd'

/**
 * Assistente. O alcance fica em etiquetas no cabeçalho; os passos de cada
 * resposta ficam recolhidos e o que foi alterado aparece dentro da resposta.
 * Configurações (modelo, chave, pastas, "Nunca ler") ficam em Ajustes.
 */
export function AssistantTool() {
  const status = useAssistant((s) => s.status)
  const chats = useAssistant((s) => s.chats)
  const currentId = useAssistant((s) => s.currentId)
  const busyId = useAssistant((s) => s.busyId)

  useEffect(() => {
    void useAssistant.getState().loadStatus()
  }, [])

  const chat = chats.find((c) => c.id === currentId) ?? null
  const busy = busyId !== null && busyId === chat?.id
  const { scrollerRef, contentRef, atEnd, toEnd } = useStickToEnd(
    chat?.id ?? null,
    chat?.messages.length ?? 0,
  )
  const repos = status?.settings.readRoots.length ?? 0
  const reads = [
    repos > 0 && `${repos} ${repos === 1 ? 'repositório' : 'repositórios'}`,
    status?.settings.claudeCode && status.claudeCodeDir && 'Claude Code',
  ].filter(Boolean)

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Assistente"
        context={
          status && (
            <>
              <Chip label="Altera" value="só a biblioteca" />
              <Chip label="Lê" value={reads.length > 0 ? reads.join(' · ') : 'só a biblioteca'} />
              <Chip
                label="Modelo"
                value={
                  (status.modelFromEnv ?? status.settings.model).split('/').pop() ?? status.settings.model
                }
              />
            </>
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
          <div className="relative flex min-h-0 flex-1 flex-col">
            <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
              {chat ? (
                <div ref={contentRef} className="mx-auto flex max-w-3xl flex-col gap-5">
                  {chat.messages.map((m, i) => (
                    <Message
                      key={m.id}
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
