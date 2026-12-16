import { GitBranch } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'projects' as const,
  label: 'Projetos',
  shortcut: '',
  group: 'tools',
  icon: GitBranch,
  description:
    'Estado do git de todos os repositórios, comandos de um clique e o mapa de acessos por cliente.',
  hue: { light: '74 106 140', dark: '156 186 216' },
} satisfies ToolManifest
