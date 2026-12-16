import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/api', () => ({ api: {} }))
vi.mock('@/lib/persist-storage', () => ({ persistStorage: undefined }))

const { nearestTextScale, nextTextScale } = await import('./appearance-store')

describe('tamanho do texto', () => {
  it('sobe e desce pela lista e para nas pontas', () => {
    expect(nextTextScale(1, 1)).toBe(1.1)
    expect(nextTextScale(1, -1)).toBe(0.9)
    expect(nextTextScale(1.5, 1)).toBe(1.5)
    expect(nextTextScale(0.8, -1)).toBe(0.8)
    expect(nextTextScale(1.3, 0)).toBe(1)
  })
  it('valor fora da lista vai para o mais próximo', () => {
    expect(nearestTextScale(0.88)).toBe(0.9)
    expect(nearestTextScale(3)).toBe(1.5)
    expect(nearestTextScale(Number.NaN)).toBe(1)
    expect(nextTextScale(1.27, 1)).toBe(1.4)
  })
})
