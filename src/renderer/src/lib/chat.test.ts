import { describe, expect, it } from 'vitest'
import { applyEvent, endsReply, newMessage, updateLast } from './chat'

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
})
