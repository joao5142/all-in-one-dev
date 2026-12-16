import { Settings } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'settings' as const,
  label: 'Ajustes',
  shortcut: 'Ctrl+,',
  group: 'footer',
  icon: Settings,
  description: 'Tema, biblioteca e backup, horas, assistente e foco.',
} satisfies ToolManifest
