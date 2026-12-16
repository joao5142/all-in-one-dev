import type { LucideIcon } from 'lucide-react'
import type { LibraryArea } from '@shared/library'

/** Onde a ferramenta aparece no menu: o uso do dia a dia fica em cima, as ferramentas pontuais embaixo. */
export type ToolGroup = 'start' | 'daily' | 'business' | 'tools' | 'footer'

/**
 * Manifesto de uma ferramenta (features/<nome>/manifest.ts): só dados, sem
 * telas, para o menu, a tela inicial, a paleta e os atalhos lerem sem
 * carregar a ferramenta.
 */
export interface ToolManifest {
  id: string
  label: string
  shortcut: string
  group: ToolGroup
  icon: LucideIcon
  description: string
  /** Área da biblioteca onde a ferramenta salva arquivos (se salvar). */
  area?: LibraryArea
  /** Cor da ferramenta em "R G B": no tema claro e nos escuros. */
  hue?: { light: string; dark: string }
}
