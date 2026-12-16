import { Workflow } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'diagrams' as const,
  label: 'Diagramas',
  shortcut: 'Ctrl+3',
  group: 'tools',
  icon: Workflow,
  area: 'diagramas',
  description: 'Tabelas a partir de SQL ou DBML, e diagramas Mermaid (sequência, fluxo, classes…).',
  hue: { light: '176 54 122', dark: '236 140 196' },
} satisfies ToolManifest
