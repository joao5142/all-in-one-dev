import { describe, expect, it } from 'vitest'
import { TAG_TONES, tagTone } from './tag-tone'

describe('tagTone', () => {
  it('é estável e ignora maiúsculas e o #', () => {
    expect(tagTone('backend')).toBe(tagTone('#Backend'))
    expect(tagTone('backend')).toBeGreaterThanOrEqual(0)
    expect(tagTone('backend')).toBeLessThan(TAG_TONES)
  })
  it('as tags mais usadas caem em tons diferentes', () => {
    const tags = ['estudos', 'metas cursos', 'atividades em alta', 'backend', 'infra', 'legado']
    expect(new Set(tags.map(tagTone)).size).toBe(tags.length)
  })
})
