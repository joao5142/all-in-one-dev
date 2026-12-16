import { Code2 } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'xml' as const,
  label: 'XML',
  shortcut: 'Ctrl+2',
  group: 'tools',
  icon: Code2,
  area: 'xml',
  description:
    'Qualquer XML: árvore, XPath, resumo, JSON e validação com regras próprias (TISS reconhecido sozinho).',
  hue: { light: '11 116 136', dark: '82 198 220' },
} satisfies ToolManifest
