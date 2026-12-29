import { describe, expect, it } from 'vitest'
import { applyEvent, endsReply, newMessage, toTurns, updateLast } from './chat'

describe('resposta em andamento', () => {
  it('junta texto, atualiza ações pelo id e fecha o que ficou rodando', () => {
    let m = newMessage('assistant', '')
    m = applyEvent(m, { type: 'text', delta: 'Olá ' })
    m = applyEvent(m, {
      type: 'activity',
      activity: { id: 'a', kind: 'read', target: 'x', detail: '', ok: true, running: true },
    })
    m = applyEvent(m, {
      type: 'activity',
      activity: { id: 'a', kind: 'read', target: 'x', detail: '2 KB', ok: true },
    })
    m = applyEvent(m, {
      type: 'activity',
      activity: { id: 'b', kind: 'read', target: 'y', detail: '', ok: true, running: true },
    })
    m = applyEvent(m, { type: 'error', message: 'caiu' })
    expect(m.text).toBe('Olá')
    expect(m.activities.map((a) => [a.id, a.detail, a.ok])).toEqual([
      ['a', '2 KB', true],
      ['b', 'interrompido', false],
    ])
    expect(m.error).toBe('caiu')
    expect(endsReply({ type: 'done', usage: { inputTokens: 1, outputTokens: 1 } })).toBe(true)
    expect(endsReply({ type: 'text', delta: 'x' })).toBe(false)
  })
  it('muda só a última mensagem', () => {
    const list = [newMessage('user', 'a'), newMessage('assistant', '')]
    const next = updateLast(list, (m) => ({ ...m, text: 'b' }))
    expect(next.map((m) => m.text)).toEqual(['a', 'b'])
  })
  it('segunda volta do app: o texto da primeira tentativa sai, o que foi lido fica', () => {
    let m = newMessage('assistant', '')
    m = applyEvent(m, { type: 'text', delta: 'Estou com um problema técnico.' })
    m = applyEvent(m, {
      type: 'activity',
      activity: { id: 'a', kind: 'read', target: 'x', detail: '2 KB', ok: true },
    })
    m = applyEvent(m, { type: 'retry' })
    m = applyEvent(m, { type: 'text', delta: 'Está no cartão.' })
    expect(m.text).toBe('Está no cartão.')
    expect(m.activities).toHaveLength(1)
  })
})

describe('o que vai ao modelo como histórico', () => {
  it('leva o que havia em cada cartão, o que o usuário fez com ele e os avisos do app', () => {
    const reply = {
      ...newMessage('assistant', 'Propus os dias que faltam.'),
      proposals: [
        {
          id: 'p1',
          title: 'Lançar nas Horas · Coopanest',
          subtitle: 'qua 23/12 a ter 29/12 · 3 dias',
          action: 'Gravar 3 dias',
          preview: {
            type: 'hours' as const,
            rows: [
              { data: 'qua 23/12', horas: null, titulo: 'Equipes' },
              { data: 'qui 24/12', horas: null, titulo: 'Perfil' },
              { data: 'ter 29/12', horas: null, titulo: 'Gateway' },
            ],
          },
          status: 'applied' as const,
          result: '3 lançamentos gravados em Coopanest',
        },
      ],
      warnings: [
        'O assistente tentou apagar, mas a sua última mensagem não pediu isso, então nada foi feito.',
      ],
    }
    const turns = toTurns([newMessage('user', 'lance o que falta'), reply])
    expect(turns[0]).toEqual({ role: 'user', text: 'lance o que falta' })
    expect(turns[1].text).toBe(
      [
        'Propus os dias que faltam.',
        '',
        '[Cartão "Lançar nas Horas · Coopanest" (qua 23/12 a ter 29/12 · 3 dias · dias: qua 23/12, qui 24/12, ter 29/12): APLICADO pelo usuário (3 lançamentos gravados em Coopanest)]',
        '[Aviso do app sobre esta resposta: O assistente tentou apagar, mas a sua última mensagem não pediu isso, então nada foi feito.]',
      ].join('\n'),
    )
  })
})
