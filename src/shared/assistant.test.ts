import { describe, expect, it } from 'vitest'
import { guardrailMarks } from './assistant'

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
