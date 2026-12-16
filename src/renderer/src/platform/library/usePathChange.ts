import { useEffect, useRef } from 'react'
import type { LibraryArea } from '@shared/library'
import { PATH_CHANGED, type PathChange } from './library-store'

/**
 * Avisa quando um arquivo/pasta da área foi renomeado ou movido, para a
 * ferramenta atualizar o caminho do documento aberto.
 */
export function usePathChange(area: LibraryArea, onChange: (from: string, to: string) => void): void {
  const ref = useRef(onChange)
  ref.current = onChange
  useEffect(() => {
    const handler = (e: Event) => {
      const { detail } = e as CustomEvent<PathChange>
      if (detail.area === area) ref.current(detail.from, detail.to)
    }
    window.addEventListener(PATH_CHANGED, handler)
    return () => window.removeEventListener(PATH_CHANGED, handler)
  }, [area])
}

/** Novo caminho de `current` se ele (ou uma pasta acima) mudou de `from` para `to`. */
export function remapPath(current: string | null, from: string, to: string): string | null {
  if (!current) return current
  if (current === from) return to
  if (current.startsWith(from + '/')) return to + current.slice(from.length)
  return current
}
