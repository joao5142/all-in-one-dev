import { FileText } from 'lucide-react'
import type { ToolManifest } from '@/app/tool-types'

/** Como a ferramenta aparece no app: menu, tela inicial, paleta, atalho e cor. */
export const manifest = {
  id: 'docs' as const,
  label: 'Docs',
  shortcut: 'Ctrl+9',
  group: 'daily',
  icon: FileText,
  area: 'docs',
  description: 'Documentos técnicos com modelo: ADR, RFC, postmortem, runbook e outros, com PDF.',
  hue: { light: '63 95 168', dark: '147 174 240' },
} satisfies ToolManifest
