import { Briefcase } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'proposals' as const,
  label: 'Propostas',
  shortcut: '',
  group: 'business',
  icon: Briefcase,
  description: 'Propostas e orçamentos em etapas, com PDF da sua marca. Aprovada, vira projeto nas Horas.',
  hue: { light: '31 122 58', dark: '111 211 148' },
} satisfies ToolManifest
