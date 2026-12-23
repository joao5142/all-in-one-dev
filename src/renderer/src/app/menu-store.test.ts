import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/persist-storage', () => ({ persistStorage: undefined }))
const { canHide, cleanHidden, useMenu } = await import('./menu-store')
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
    expect(useMenu.getState().hidden).toEqual(['xml', 'wiki'])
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
