import { useEffect, useRef } from 'react'
import type { LibraryArea } from '@shared/library'
import { useNav } from '@/app/nav-store'

/** Reage a pedidos "abrir este arquivo" vindos da paleta, recentes etc. */
export function useOpenRequest(area: LibraryArea, open: (path: string) => void): void {
  const request = useNav((s) => s.openRequest)
  const ref = useRef(open)
  ref.current = open
  useEffect(() => {
    if (request && request.area === area) ref.current(request.path)
  }, [request, area])
}
