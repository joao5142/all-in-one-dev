import { useEffect, useRef } from 'react'
import { useNav, type Transfer } from '@/app/nav-store'
import type { ToolId } from '@/app/tools'

/** Recebe conteúdo enviado por outra ferramenta ("Enviar para"). */
export function useTransfer(tool: ToolId, receive: (t: Transfer) => void): void {
  const transfer = useNav((s) => s.transfer)
  const ref = useRef(receive)
  ref.current = receive
  useEffect(() => {
    if (transfer && transfer.to === tool) {
      ref.current(transfer)
      useNav.getState().consumeTransfer()
    }
  }, [transfer, tool])
}
