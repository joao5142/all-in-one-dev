import { ListTodo } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'plan' as const,
  label: 'Plano',
  shortcut: '',
  group: 'daily',
  icon: ListTodo,
  description: 'A semana e as atividades do dia.',
  hue: { light: '168 52 79', dark: '240 132 158' },
} satisfies ToolManifest
