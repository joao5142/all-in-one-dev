import { describe, expect, it } from 'vitest'
import { collapseGuardrailMarks, guardrailMarks } from './assistant'

describe('marcas do filtro do OpenRouter', () => {
  it('acha as marcas, sem repetir', () => {
    expect(
      guardrailMarks('Eu [PERSON_NAME] sua solicitação, me [PERSON_NAME] o mês. Mora em [ADDRESS].'),
    ).toEqual(['PERSON_NAME', 'ADDRESS'])
  })
  it('ignora texto normal e a marca do próprio app', () => {
    expect(guardrailMarks('Senha: [OCULTADO: valor de credencial] em [link](x)')).toEqual([])
  })
})

describe('marcas aninhadas do filtro do OpenRouter', () => {
  it('desfaz camadas de [REDACTED] dentro de [REDACTED]', () => {
    expect(
      collapseGuardrailMarks(
        '[R[R[REDACTED]DACT[REDACTED]D]DACT[R[REDACTED]DACT[REDACTED]D]D]o, me desculpe.',
      ),
    ).toBe('[REDACTED]o, me desculpe.')
  })
  it('desfaz [REDACTED] dentro de [PERSON_NAME]', () => {
    expect(
      collapseGuardrailMarks(
        'Por favor, me [P[R[REDACTED]DACT[REDACTED]D]RSO[R[REDACTED]DACT[REDACTED]D]_[R[REDACTED]DACT[REDACTED]D]AM[R[REDACTED]DACT[REDACTED]D]] um título',
      ),
    ).toBe('Por favor, me [PERSON_NAME] um título')
  })
  it('acha [REDACTED] como marca do filtro', () => {
    expect(guardrailMarks('Ok, [R[REDACTED]DACT[REDACTED]D] dia 14')).toEqual(['REDACTED'])
  })
  it('não mexe em colchetes comuns', () => {
    expect(collapseGuardrailMarks('[link](x) [OCULTADO: token] [A]')).toBe('[link](x) [OCULTADO: token] [A]')
  })
})
