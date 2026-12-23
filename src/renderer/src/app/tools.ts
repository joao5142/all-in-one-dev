import { Home } from 'lucide-react'
import { manifest as assistant } from '@/features/assistant/manifest'
import { manifest as code } from '@/features/code/manifest'
import { manifest as diagrams } from '@/features/diagrams/manifest'
import { manifest as docs } from '@/features/docs/manifest'
import { manifest as email } from '@/features/email/manifest'
import { manifest as focus } from '@/features/focus/manifest'
import { manifest as hours } from '@/features/hours/manifest'
import { manifest as http } from '@/features/http/manifest'
import { manifest as notes } from '@/features/notes/manifest'
import { manifest as plan } from '@/features/plan/manifest'
import { manifest as projects } from '@/features/projects/manifest'
import { manifest as proposals } from '@/features/proposals/manifest'
import { manifest as settings } from '@/features/settings/manifest'
import { manifest as sql } from '@/features/sql/manifest'
import { manifest as transfer } from '@/features/transfer/manifest'
import { manifest as wiki } from '@/features/wiki/manifest'
import { manifest as xml } from '@/features/xml/manifest'
import type { LibraryArea } from '@shared/library'
import type { ToolManifest } from './tool-types'

export type { ToolGroup } from './tool-types'

const home = {
  id: 'home' as const,
  label: 'Início',
  shortcut: 'Ctrl+0',
  group: 'start',
  icon: Home,
  description: 'O que fazer agora.',
} satisfies ToolManifest

/**
 * Registro único das ferramentas, na ordem do menu. Menu, tela inicial, paleta
 * e atalhos leem daqui; cada ferramenta descreve a si mesma no próprio
 * manifest.ts. A tela e os ajustes de cada uma ficam em app/views.ts.
 */
export const TOOLS = [
  home,
  plan,
  hours,
  assistant,
  notes,
  wiki,
  docs,
  email,
  focus,
  proposals,
  projects,
  http,
  sql,
  transfer,
  code,
  xml,
  diagrams,
  settings,
] as const satisfies readonly ToolManifest[]

export type ToolId = (typeof TOOLS)[number]['id']
export type ToolDef = ToolManifest & { id: ToolId }

export const toolById = (id: ToolId): ToolDef => (TOOLS.find((t) => t.id === id) ?? TOOLS[0]) as ToolDef

export const toolByArea = (area: LibraryArea): ToolDef =>
  (TOOLS.find((t) => 'area' in t && t.area === area) ?? TOOLS[0]) as ToolDef

export function isToolId(value: string): value is ToolId {
  return TOOLS.some((t) => t.id === value)
}
