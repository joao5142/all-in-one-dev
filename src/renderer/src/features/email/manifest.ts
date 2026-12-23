import { Mail } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'email' as const,
  label: 'E-mail',
  shortcut: '',
  group: 'daily',
  icon: Mail,
  description: 'Todas as suas contas numa caixa só, para ler, buscar e baixar anexos.',
  hue: { light: '180 73 44', dark: '229 154 127' },
} satisfies ToolManifest
