import { TOOLS, isToolId, type ToolDef, type ToolId } from './tools'

/** Um grupo do menu: os três de origem ou os que a pessoa criar. */
export interface MenuGroup {
  id: string
  name: string
  tools: ToolId[]
}

/** Onde soltar uma tela: antes ou depois de outra, ou no fim de um grupo. */
export type MenuTarget = { tool: ToolId; after: boolean } | { group: string }

export const NAME_MAX = 40
const ORIGIN = [
  ['daily', 'Dia a dia'],
  ['business', 'Empresa'],
  ['tools', 'Ferramentas'],
] as const

/** Início e Ajustes ficam sempre no menu: sem Ajustes não haveria como trazer o resto de volta. */
export const canHide = (tool: Pick<ToolDef, 'group'>): boolean => ORIGIN.some(([id]) => id === tool.group)

/** As telas que podem mudar de lugar, na ordem de origem. */
export const MENU_TOOLS: ToolDef[] = TOOLS.filter((t: ToolDef) => canHide(t))

export const defaultGroups = (): MenuGroup[] =>
  ORIGIN.map(([id, name]) => ({
    id,
    name,
    tools: MENU_TOOLS.filter((t) => t.group === id).map((t) => t.id),
  }))

/**
 * O que foi salvo, conferido: cada tela aparece uma vez só. A que não estiver lá (nova numa
 * versão futura) entra no grupo de origem dela, ou no último se ele foi apagado.
 */
export function cleanGroups(saved: unknown): MenuGroup[] {
  if (!Array.isArray(saved)) return defaultGroups()
  const seen = new Set<ToolId>()
  const ids = new Set<string>()
  const groups: MenuGroup[] = []
  for (const g of saved as Array<Partial<MenuGroup> | null>) {
    if (typeof g?.id !== 'string' || !g.id || ids.has(g.id) || !Array.isArray(g.tools)) continue
    ids.add(g.id)
    const tools: ToolId[] = []
    for (const id of g.tools as unknown[]) {
      if (typeof id !== 'string' || !isToolId(id) || seen.has(id)) continue
      if (!MENU_TOOLS.some((t) => t.id === id)) continue
      seen.add(id)
      tools.push(id)
    }
    const name = typeof g.name === 'string' ? g.name.trim().slice(0, NAME_MAX) : ''
    groups.push({ id: g.id, name: name || 'Grupo', tools })
  }
  if (!groups.length) return defaultGroups()
  for (const t of MENU_TOOLS)
    if (!seen.has(t.id)) (groups.find((g) => g.id === t.group) ?? groups.at(-1)!).tools.push(t.id)
  return groups
}

/** Devolve a mesma lista (o mesmo objeto) quando nada muda. */
export function moveTool(groups: MenuGroup[], id: ToolId, to: MenuTarget): MenuGroup[] {
  if ('tool' in to ? to.tool === id : !groups.some((g) => g.id === to.group)) return groups
  const next = groups.map((g) => {
    const tools = g.tools.filter((t) => t !== id)
    if ('group' in to) {
      if (g.id === to.group) tools.push(id)
    } else {
      const at = tools.indexOf(to.tool)
      if (at >= 0) tools.splice(at + (to.after ? 1 : 0), 0, id)
    }
    return { ...g, tools }
  })
  const same = next.every((g, i) => g.tools.join() === groups[i]!.tools.join())
  return same ? groups : next
}

/** Um passo para cima ou para baixo (teclado). Na ponta, passa para o grupo vizinho. */
export function stepTool(groups: MenuGroup[], id: ToolId, delta: -1 | 1): MenuGroup[] {
  const at = groups.findIndex((g) => g.tools.includes(id))
  if (at < 0) return groups
  const { tools } = groups[at]!
  const neighbor = tools[tools.indexOf(id) + delta]
  if (neighbor) return moveTool(groups, id, { tool: neighbor, after: delta > 0 })
  const next = groups[at + delta]
  if (!next) return groups
  const first = next.tools[0]
  return moveTool(groups, id, delta > 0 && first ? { tool: first, after: false } : { group: next.id })
}

/** Põe o grupo no lugar de outro. */
export function moveGroup(groups: MenuGroup[], id: string, to: string): MenuGroup[] {
  const from = groups.findIndex((g) => g.id === id)
  const target = groups.findIndex((g) => g.id === to)
  if (from < 0 || target < 0 || from === target) return groups
  const next = [...groups]
  const [group] = next.splice(from, 1)
  next.splice(target, 0, group!)
  return next
}

/** O grupo que recebe as telas de um grupo apagado: o de cima, ou o de baixo se ele é o primeiro. */
export const heirOf = (groups: MenuGroup[], id: string): MenuGroup | undefined => {
  const at = groups.findIndex((g) => g.id === id)
  return at < 0 ? undefined : (groups[at - 1] ?? groups[at + 1])
}

export function removeGroup(groups: MenuGroup[], id: string): MenuGroup[] {
  const heir = heirOf(groups, id)
  const gone = groups.find((g) => g.id === id)
  if (!heir || !gone) return groups
  const first = groups[0] === gone
  return groups
    .filter((g) => g !== gone)
    .map((g) =>
      g === heir ? { ...g, tools: first ? [...gone.tools, ...g.tools] : [...g.tools, ...gone.tools] } : g,
    )
}
