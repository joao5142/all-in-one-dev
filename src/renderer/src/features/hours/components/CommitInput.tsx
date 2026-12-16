import { useEffect, useState, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/cn'

interface CommitInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string
  /** Chamado ao sair do campo ou apertar Enter, só se o texto mudou. */
  onCommit: (value: string) => void
}

/** Aparência dos campos. A largura fica por conta de quem usa. */
export const FIELD =
  'h-8 min-w-0 rounded-lg border border-line bg-bg px-2.5 text-ink placeholder:text-ink-faint'

/**
 * Campo de texto que grava ao sair (ou Enter), não a cada tecla. Enquanto o
 * usuário digita o valor é local; se o valor de fora mudar e o campo não
 * estiver em edição, ele acompanha.
 */
export function CommitInput({ value, onCommit, className, onKeyDown, ...rest }: CommitInputProps) {
  const [draft, setDraft] = useState(value)
  const [editing, setEditing] = useState(false)

  useEffect(() => {
    if (!editing) setDraft(value)
  }, [value, editing])

  const commit = () => {
    setEditing(false)
    if (draft !== value) onCommit(draft)
  }

  return (
    <input
      {...rest}
      value={draft}
      onFocus={() => setEditing(true)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        if (e.key === 'Escape') {
          setDraft(value)
          setEditing(false)
        }
        onKeyDown?.(e)
      }}
      className={cn(FIELD, 'w-full', className)}
    />
  )
}
