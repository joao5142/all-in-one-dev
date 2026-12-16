import { describe, expect, it } from 'vitest'
import { matches } from './search'

describe('matches', () => {
  it('ignora acentos, maiúsculas e ordem das palavras', () => {
    expect(matches('Validar lote 0412 — Faturação', 'faturacao lote')).toBe(true)
    expect(matches('Diagramas', 'notas')).toBe(false)
    expect(matches('qualquer', '')).toBe(true)
  })
})
