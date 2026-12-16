import type { McpInfo } from '@shared/hours'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { copyText } from '@/lib/clipboard'

/** Como ligar um Claude às Horas (servidor MCP). */
export function McpDialog({ mcp, onClose }: { mcp: McpInfo; onClose: () => void }) {
  return (
    <Modal
      title="Conectar um Claude às Horas"
      onClose={onClose}
      width="max-w-2xl"
      footer={<Button onClick={onClose}>Fechar</Button>}
    >
      <p className="text-ink-muted">
        O Claude inicia um pequeno servidor (MCP) que lê e grava os mesmos arquivos desta tela. Precisa do
        Node instalado; o app não precisa estar aberto. O que o Claude lançar aparece aqui marcado como
        "Claude".
      </p>
      {!mcp.available && (
        <p className="rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-warn">
          O arquivo do servidor ainda não existe. Rode <code className="font-mono">npm run build:mcp</code> na
          pasta do projeto.
        </p>
      )}
      <Snippet
        title="Claude Code"
        hint="Rode no terminal uma vez. Vale para todos os projetos."
        code={mcp.codeCommand}
      />
      <Snippet
        title="Claude Desktop"
        hint="Em Configurações → Desenvolvedor → Editar configuração, junte este trecho ao claude_desktop_config.json e reabra o app."
        code={mcp.desktopConfig}
      />
    </Modal>
  )
}

function Snippet({ title, hint, code }: { title: string; hint: string; code: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold">{title}</h3>
          <p className="text-xs text-ink-muted">{hint}</p>
        </div>
        <Button size="sm" onClick={() => void copyText(code)}>
          Copiar
        </Button>
      </div>
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-line bg-bg p-3 font-mono text-xs">
        {code}
      </pre>
    </div>
  )
}
