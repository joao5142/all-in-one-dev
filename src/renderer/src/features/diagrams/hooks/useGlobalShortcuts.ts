import { useEffect } from 'react'

interface ShortcutHandlers {
  /** Só escuta enquanto a ferramenta está na tela. */
  enabled?: boolean
  onSave?: () => void
  onSaveAs?: () => void
  onUndo?: () => void
  onRedo?: () => void
}

function isEditableTarget(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false
  const tag = el.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  if (el.isContentEditable) return true
  return false
}

export function useGlobalShortcuts({ enabled = true, onSave, onSaveAs, onUndo, onRedo }: ShortcutHandlers) {
  useEffect(() => {
    if (!enabled) return
    const handler = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey
      if (!mod) return

      const key = event.key.toLowerCase()

      if (key === 's' && !event.altKey) {
        event.preventDefault()
        if (event.shiftKey) onSaveAs?.()
        else onSave?.()
        return
      }

      if (isEditableTarget(event.target)) return

      if (key === 'z' && !event.shiftKey && !event.altKey) {
        event.preventDefault()
        onUndo?.()
        return
      }
      if ((key === 'z' && event.shiftKey && !event.altKey) || key === 'y') {
        event.preventDefault()
        onRedo?.()
      }
    }

    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [enabled, onSave, onSaveAs, onUndo, onRedo])
}
