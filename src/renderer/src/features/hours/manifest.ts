import { CalendarClock } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'hours' as const,
  label: 'Horas',
  shortcut: 'Ctrl+6',
  group: 'daily',
  icon: CalendarClock,
  description: 'O que foi feito em cada projeto, mês a mês, com relatório em PDF.',
  hue: { light: '15 122 98', dark: '92 200 168' },
} satisfies ToolManifest
