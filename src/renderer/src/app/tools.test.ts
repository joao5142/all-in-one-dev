import { describe, expect, it } from 'vitest'
import { TOOLS } from './tools'

// Toda pasta em features/ (achada pelos arquivos que ela tem).
const folderOf = (path: string): string => path.split('/')[2]!
const ANY_FILE = Object.keys(import.meta.glob('../features/*/**/*.{ts,tsx}'))
const MANIFESTS = new Set(Object.keys(import.meta.glob('../features/*/manifest.ts')).map(folderOf))
const INDEXES = new Set(Object.keys(import.meta.glob('../features/*/index.ts')).map(folderOf))

describe('registro de ferramentas', () => {
  it('ids e atalhos não se repetem', () => {
    const ids = TOOLS.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    const shortcuts = TOOLS.map((t) => t.shortcut).filter(Boolean)
    expect(new Set(shortcuts).size).toBe(shortcuts.length)
  })

  it('cores no formato "R G B" (0–255), uma para o claro e outra para o escuro', () => {
    const rgb = /^(\d{1,3}) (\d{1,3}) (\d{1,3})$/
    for (const tool of TOOLS) {
      if (!('hue' in tool)) continue
      for (const value of [tool.hue.light, tool.hue.dark]) {
        const m = rgb.exec(value)
        expect(m, `${tool.id}: ${value}`).not.toBeNull()
        expect(m!.slice(1).every((n) => Number(n) <= 255)).toBe(true)
      }
    }
  })

  it('toda pasta de ferramenta tem manifest.ts e index.ts, e está no registro', () => {
    const ids = new Set<string>(TOOLS.map((t) => t.id))
    const folders = new Set(ANY_FILE.map(folderOf))
    expect(folders.size).toBe(TOOLS.length - 1) // todas menos Início
    for (const folder of folders) {
      expect(MANIFESTS.has(folder), `${folder}/manifest.ts`).toBe(true)
      expect(INDEXES.has(folder), `${folder}/index.ts`).toBe(true)
      expect(ids.has(folder), `${folder} fora de app/tools.ts`).toBe(true)
    }
  })
})
