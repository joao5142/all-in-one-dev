import { useEffect, useRef } from 'react'

/**
 * Atalho de teclado com Ctrl/Cmd, ativo só enquanto `enabled` for verdadeiro
 * (normalmente: a ferramenta dona está na tela).
 */
export function useHotkey(
  key: string,
  handler: (e: KeyboardEvent) => void,
  enabled = true,
  shift = false,
): void {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey === shift && !e.altKey && e.key.toLowerCase() === key) {
        e.preventDefault()
        ref.current(e)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [key, enabled, shift])
}
