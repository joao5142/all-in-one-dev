import { KeyRound, CircleHelp } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { openSettings } from '@/app/settings-nav'
import { useAssistant } from '../assistant-store'
import { useCapabilities } from '../capabilities-store'

export function Chip({ label, value }: { label: string; value: string }) {
  return (
    <button
      type="button"
      onClick={() => openSettings('assistente')}
      title="Ajustes do assistente"
      className="inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border border-line px-2.5 text-xs hover:border-ink-faint"
    >
      <span className="text-ink-faint">{label}</span>
      <span className="max-w-[200px] truncate">{value}</span>
    </button>
  )
}

export function Welcome({ hasKey }: { hasKey: boolean }) {
  const send = (text: string) => void useAssistant.getState().send(text)
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center gap-3 text-center">
      <h2 className="text-lg font-semibold">Pergunte sobre o que está na sua biblioteca</h2>
      <p className="text-ink-muted">
        O assistente procura e lê suas notas, horas, diagramas e os repositórios autorizados. Ele cria, edita
        e apaga quando você pede, e só dentro da biblioteca.
      </p>
      {hasKey ? (
        <div className="flex flex-wrap justify-center gap-2">
          {[
            'O que eu fiz neste mês?',
            'Quais notas falam de deploy?',
            'Crie uma nota com um resumo das minhas tarefas',
          ].map((example) => (
            <Button key={example} size="sm" onClick={() => send(example)}>
              {example}
            </Button>
          ))}
          <Button
            size="sm"
            variant="ghost"
            icon={<CircleHelp size={13} />}
            onClick={() => useCapabilities.getState().show()}
          >
            Ver tudo o que ele faz
          </Button>
        </div>
      ) : (
        <div className="flex flex-col items-center gap-2">
          <p className="text-warn">
            Falta a chave: defina <code className="font-mono">OPENROUTER_API_KEY</code> no arquivo .env.
          </p>
          <Button
            variant="primary"
            icon={<KeyRound size={14} />}
            onClick={async () => {
              await useAssistant.getState().openEnvFile()
              // Ao voltar para o app depois de salvar o arquivo, o estado é conferido de novo.
              window.addEventListener('focus', () => void useAssistant.getState().loadStatus(), {
                once: true,
              })
            }}
          >
            Abrir .env
          </Button>
        </div>
      )}
    </div>
  )
}
