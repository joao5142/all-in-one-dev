import { Database } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'sql' as const,
  label: 'SQL',
  shortcut: '',
  group: 'tools',
  icon: Database,
  area: 'sql',
  description:
    'Cliente MySQL, PostgreSQL e SQLite por projeto, com produção só leitura, consultas salvas e um agente que lê o schema e consulta.',
  hue: { light: '3 105 161', dark: '124 196 240' },
} satisfies ToolManifest
