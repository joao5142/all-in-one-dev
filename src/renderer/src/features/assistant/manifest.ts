import { Sparkles } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'assistant' as const,
  label: 'Assistente',
  shortcut: 'Ctrl+7',
  group: 'daily',
  icon: Sparkles,
  description: 'Pergunte sobre suas notas, horas e repositórios.',
  hue: { light: '109 67 214', dark: '169 147 255' },
} satisfies ToolManifest
