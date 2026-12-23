import { ArrowUpDown } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'transfer' as const,
  label: 'Transferir',
  shortcut: '',
  group: 'tools',
  icon: ArrowUpDown,
  description: 'Arquivos entre o computador e o celular pelo Wi-Fi, sem instalar nada.',
  hue: { light: '15 118 110', dark: '79 195 184' },
} satisfies ToolManifest
