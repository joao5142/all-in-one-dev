import { NotebookPen } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'notes' as const,
  label: 'Notas',
  shortcut: 'Ctrl+4',
  group: 'daily',
  icon: NotebookPen,
  area: 'notas',
  description: 'Notas em pastas e subpastas, com tags e prévia de Markdown.',
  hue: { light: '154 91 6', dark: '240 180 92' },
} satisfies ToolManifest
