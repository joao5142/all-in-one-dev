import { describe, expect, it } from 'vitest'
import { groundingWarnings } from './assistant-grounding'

const INVENTADO = `As atividades que encontrei foram:
- 14/12: Commits sobre "Ajustes na UI do dashboard principal" e "Implementação de testes unitários para o módulo de pagamentos", e uma sessão do Claude Code sobre "script SQL de backup".
- 15/12: Commits sobre "Correção de bug de exibição de datas no relatório mensal".`

describe('groundingWarnings', () => {
  it('commits entre aspas que nenhuma ferramenta leu viram aviso', () => {
    const w = groundingWarnings({
      text: INVENTADO,
      toolOutputs: [],
      toolNames: [],
      history: ['lança as horas'],
    })
    expect(w).toHaveLength(2)
    expect(w[0]).toContain('4 de 4 trechos')
    expect(w[1]).toContain('nenhum commit nem sessão')
  })

  it('o que veio da ferramenta não gera aviso, mesmo com acento e caixa diferentes', () => {
    const out = JSON.stringify({
      dias: [
        {
          data: '2026-12-14',
          commits: [
            '[web] ajustes na UI do dashboard principal',
            '[web] implementacao de testes unitarios para o modulo de pagamentos',
          ],
          claude: ['[web] script SQL de backup'],
        },
      ],
    })
    const w = groundingWarnings({
      text: INVENTADO.split('\n- 15/12')[0] + '\n- 15/12: nada.',
      toolOutputs: [out],
      toolNames: ['horas_levantar_atividade'],
      history: [],
    })
    expect(w).toEqual([])
  })

  it('citar o próprio usuário não é inventar', () => {
    const w = groundingWarnings({
      text: 'Você pediu "relatório de dezembro completo" e "sem os fins de semana".',
      toolOutputs: [],
      toolNames: [],
      history: ['quero o relatório de dezembro completo, sem os fins de semana'],
    })
    expect(w).toEqual([])
  })
})
