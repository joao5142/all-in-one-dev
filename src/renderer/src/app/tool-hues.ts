import type { CSSProperties } from 'react'
import { THEMES } from '@/platform/appearance/appearance-store'
import { TOOLS, type ToolId } from './tools'

/**
 * Cor de cada ferramenta: vem do `hue` do manifest.ts dela (um tom para o tema
 * claro, outro para os escuros) e vira a variável CSS `--hue-<id>` no <html>.
 * Ferramenta nova com `hue` no manifesto já ganha a cor, sem mexer no CSS.
 */
export function applyToolHues(dark: boolean): void {
  const root = document.documentElement.style
  for (const tool of TOOLS) {
    if ('hue' in tool) root.setProperty(`--hue-${tool.id}`, dark ? tool.hue.dark : tool.hue.light)
  }
}

const themeIsDark = (): boolean => {
  const id = document.documentElement.dataset.theme
  return (THEMES.find((t) => t.id === id) ?? THEMES[0]!).dark
}

/** Aplica as cores agora e de novo a cada troca de tema (o atributo data-theme do <html>). */
export function startToolHues(): void {
  applyToolHues(themeIsDark())
  new MutationObserver(() => applyToolHues(themeIsDark())).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  })
}

/** Dentro de uma ferramenta (ou no item dela no menu), `--hue` é a cor dela. */
export function toolHueStyle(id: ToolId): CSSProperties | undefined {
  const tool = TOOLS.find((t) => t.id === id)
  return tool && 'hue' in tool ? ({ '--hue': `var(--hue-${id})` } as CSSProperties) : undefined
}
