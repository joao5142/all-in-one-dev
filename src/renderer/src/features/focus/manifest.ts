import { Timer } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'focus' as const,
  label: 'Foco',
  shortcut: 'Ctrl+5',
  group: 'daily',
  icon: Timer,
  description: 'Pomodoro, tarefas, snippets e floresta.',
  hue: { light: '194 70 42', dark: '243 139 109' },
} satisfies ToolManifest
