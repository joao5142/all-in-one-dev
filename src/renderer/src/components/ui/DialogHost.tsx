import { useState } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'
import { useDialogs, type DialogRequest } from './dialogs'

export function DialogHost() {
  const current = useDialogs((s) => s.current)
  if (!current) return null
  // `key` recria o formulário a cada novo pedido.
  return <DialogBody key={Math.random()} request={current} />
}

function DialogBody({ request }: { request: DialogRequest }) {
  const close = useDialogs((s) => s.close)
  const [value, setValue] = useState(request.kind === 'prompt' ? (request.defaultValue ?? '') : '')
  const [error, setError] = useState<string | null>(null)

  const cancel = () => {
    close()
    if (request.kind === 'prompt') request.resolve(null)
    else request.resolve(false)
  }

  const submit = () => {
    if (request.kind === 'prompt') {
      const problem = request.validate?.(value) ?? null
      if (problem) return setError(problem)
      close()
      request.resolve(value.trim())
    } else {
      close()
      request.resolve(true)
    }
  }

  return (
    <Modal
      title={request.title}
      onClose={cancel}
      footer={
        <>
          <Button onClick={cancel}>Cancelar</Button>
          <Button
            variant={request.kind === 'confirm' && request.danger ? 'danger' : 'primary'}
            onClick={submit}
          >
            {request.confirmLabel ?? 'OK'}
          </Button>
        </>
      }
    >
      {request.kind === 'confirm' && request.message && <p className="text-ink-muted">{request.message}</p>}
      {request.kind === 'prompt' && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
          className="flex flex-col gap-1.5"
        >
          {request.label && (
            <label htmlFor="dialog-input" className="text-xs text-ink-muted">
              {request.label}
            </label>
          )}
          <input
            id="dialog-input"
            autoFocus
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setError(null)
            }}
            onFocus={(e) => {
              // Seleciona só o nome, sem a extensão.
              const dot = e.target.value.lastIndexOf('.')
              e.target.setSelectionRange(0, dot > 0 ? dot : e.target.value.length)
            }}
            className="h-9 rounded-lg border border-line bg-bg px-3 text-ink outline-hidden focus:border-accent"
          />
          {error && <p className="text-xs text-danger">{error}</p>}
        </form>
      )}
    </Modal>
  )
}
