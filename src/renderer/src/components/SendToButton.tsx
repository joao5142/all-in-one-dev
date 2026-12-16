import { Send } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { openContextMenu, type MenuEntry } from '@/components/ui/context-menu'

/** Botão "Enviar para ▾" que abre um menu com as ferramentas de destino. */
export function SendToButton({ items }: { items: MenuEntry[] }) {
  return (
    <Button
      icon={<Send size={13} />}
      disabled={items.length === 0}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        openContextMenu({ clientX: r.left, clientY: r.bottom + 4, preventDefault: () => undefined }, items)
      }}
    >
      Enviar para
    </Button>
  )
}
