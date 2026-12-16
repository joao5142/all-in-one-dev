import { BookOpenText } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'wiki' as const,
  label: 'Wiki',
  shortcut: 'Ctrl+8',
  group: 'daily',
  icon: BookOpenText,
  area: 'wiki',
  description: 'Seu cofre do Obsidian: notas de estudo com links, imagens e diagramas.',
  hue: { light: '77 122 18', dark: '168 214 114' },
} satisfies ToolManifest
