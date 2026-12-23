import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuGroup } from './menu-store'
import type { ToolId } from './tools'

vi.mock('@/lib/persist-storage', () => ({ persistStorage: undefined }))
const { MENU_TOOLS, canHide, cleanGroups, cleanHidden, defaultGroups, moveGroup, moveTool, removeGroup, stepTool, useMenu } = await import('./menu-store') // prettier-ignore
const { TOOLS } = await import('./tools')

describe('menu', () => {
  beforeEach(() => useMenu.getState().showAll())

  it('Início e Ajustes nunca saem', () => {
    useMenu.getState().hide('home')
    useMenu.getState().hide('settings')
    expect(useMenu.getState().hidden).toEqual([])
    expect(TOOLS.filter((t) => !canHide(t)).map((t) => t.id)).toEqual(['home', 'settings'])
  })

  it('esconde uma vez só, mostra e mostra tudo', () => {
    const { hide, show, showAll } = useMenu.getState()
    hide('xml')
    hide('xml')
    hide('wiki')
    expect(useMenu.getState().hidden).toEqual(['wiki', 'xml'])
    show('xml')
    expect(useMenu.getState().hidden).toEqual(['wiki'])
    showAll()
    expect(useMenu.getState().hidden).toEqual([])
  })

  it('ajuste salvo por outra versão, ou editado à mão, não quebra o menu', () => {
    expect(cleanHidden(['xml', 'nao-existe', 3, 'settings', 'xml'])).toEqual(['xml'])
    expect(cleanHidden('xml')).toEqual([])
    expect(cleanHidden(undefined)).toEqual([])
  })
})

describe('ordem e grupos', () => {
  const G = () => [
    { id: 'a', name: 'A', tools: ['plan', 'hours'] as ToolId[] },
    { id: 'b', name: 'B', tools: ['sql'] as ToolId[] },
    { id: 'c', name: 'C', tools: [] as ToolId[] },
  ]
  const show = (groups: MenuGroup[]) => groups.map((g) => `${g.id}:${g.tools.join(',')}`).join(' ')

  it('move antes, depois e para o fim de um grupo', () => {
    expect(show(moveTool(G(), 'sql', { tool: 'hours', after: false }))).toBe('a:plan,sql,hours b: c:')
    expect(show(moveTool(G(), 'plan', { tool: 'hours', after: true }))).toBe('a:hours,plan b:sql c:')
    expect(show(moveTool(G(), 'plan', { group: 'c' }))).toBe('a:hours b:sql c:plan')
    const same = G()
    expect(moveTool(same, 'plan', { tool: 'hours', after: false })).toBe(same)
    expect(moveTool(same, 'plan', { group: 'nao-existe' })).toBe(same)
  })

  it('pelo teclado, passa de um grupo para o outro nas pontas', () => {
    expect(show(stepTool(G(), 'hours', 1))).toBe('a:plan b:hours,sql c:')
    expect(show(stepTool(G(), 'sql', -1))).toBe('a:plan,hours,sql b: c:')
    expect(show(stepTool(G(), 'sql', 1))).toBe('a:plan,hours b: c:sql')
    const same = G()
    expect(stepTool(same, 'plan', -1)).toBe(same)
  })

  it('muda grupos de lugar; apagar passa as telas para o vizinho', () => {
    expect(show(moveGroup(G(), 'c', 'a'))).toBe('c: a:plan,hours b:sql')
    expect(show(moveGroup(G(), 'a', 'b'))).toBe('b:sql a:plan,hours c:')
    expect(show(removeGroup(G(), 'b'))).toBe('a:plan,hours,sql c:')
    expect(show(removeGroup(G(), 'a'))).toBe('b:plan,hours,sql c:')
    const only = G().slice(0, 1)
    expect(removeGroup(only, 'a')).toBe(only)
  })

  it('salvo por outra versão ou editado à mão: nenhuma tela some nem aparece duas vezes', () => {
    const all = MENU_TOOLS.map((t) => t.id).sort()
    for (const saved of [undefined, [], 'x', [null, { id: 3 }], G(), [{ id: 'z', name: ' ', tools: ['sql', 'sql', 'home', 'nada', 7] }, { id: 'z', tools: [] }]]) // prettier-ignore
      expect(cleanGroups(saved).flatMap((g) => g.tools).sort()).toEqual(all) // prettier-ignore
    const [z] = cleanGroups([{ id: 'z', name: ' ', tools: ['sql', 'home'] }])
    expect([z!.name, z!.tools[0]]).toEqual(['Grupo', 'sql'])
    // Tela nova numa versão futura volta para o grupo de origem, se ele existir.
    const groups = defaultGroups()
    groups[0]!.tools = groups[0]!.tools.filter((t) => t !== 'email')
    expect(cleanGroups(groups)[0]!.tools).toContain('email')
  })
})
