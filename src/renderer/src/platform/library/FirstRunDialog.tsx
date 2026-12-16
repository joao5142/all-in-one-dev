import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useLibrary } from './library-store'

/** Primeira execução: o usuário decide onde ficam os arquivos antes de começar. */
export function FirstRunDialog() {
  const info = useLibrary((s) => s.info)
  if (!info || info.configured) return null
  const { chooseRoot, confirmRoot } = useLibrary.getState()
  return (
    <Modal
      title="Onde guardar suas coisas?"
      onClose={() => void confirmRoot()}
      width="max-w-lg"
      footer={
        <>
          <Button onClick={() => void chooseRoot()}>Escolher outra pasta…</Button>
          <Button variant="primary" onClick={() => void confirmRoot()}>
            Usar esta pasta
          </Button>
        </>
      }
    >
      <p className="text-ink-muted">
        Notas, códigos, diagramas, XML, tarefas e snippets ficam numa pasta do seu computador, organizados em
        subpastas. Se você já tem uma biblioteca do All in One Dev (antes Dev Suite), escolha a pasta dela.
      </p>
      <p className="rounded-lg border border-line bg-bg px-3 py-2 font-mono text-xs">{info.root}</p>
    </Modal>
  )
}
