import { Braces } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'code' as const,
  label: 'Código',
  shortcut: 'Ctrl+1',
  group: 'tools',
  icon: Braces,
  area: 'codigo',
  description:
    'Formatar, validar, comparar e converter JSON, SQL, JS, HTML, CSS, YAML e Markdown, e snippets para copiar.',
  hue: { light: '34 89 196', dark: '111 168 255' },
} satisfies ToolManifest
