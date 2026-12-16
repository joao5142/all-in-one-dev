import { Globe } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'http' as const,
  label: 'HTTP',
  shortcut: '',
  group: 'tools',
  icon: Globe,
  area: 'http',
  description: 'Requisições em arquivos .http por cliente, com ambientes e segredos fora do arquivo.',
  hue: { light: '155 47 174', dark: '215 138 230' },
} satisfies ToolManifest
