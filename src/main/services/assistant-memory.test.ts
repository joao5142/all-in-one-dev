import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { hoursContext } from './assistant-context'
import { ToolMemory, withRecall } from './assistant-memory'
import { HoursService } from './hours-service'

const read = (name: string, input: unknown, output: string) => ({ name, input, output })

describe('memória das leituras da conversa', () => {
  it('guarda por conversa, troca a leitura repetida e ignora alterações e erros', () => {
    const m = new ToolMemory()
    m.remember('a', [
      read('ler_arquivo', { caminho: 'x' }, '"velho"'),
      read('apagar', { caminho: 'x' }, '{}'),
      read('ler_arquivo', { caminho: 'y' }, '{"erro":"não existe"}'),
    ])
    m.remember('a', [read('ler_arquivo', { caminho: 'x' }, '"novo"')])
    expect(m.recall('a').map((r) => r.output)).toEqual(['"novo"'])
    expect(m.recall('b')).toEqual([])
  })

  it('vence em 30 minutos; cartão aplicado derruba arquivos e horas, não os commits', () => {
    let now = 0
    const m = new ToolMemory(() => now)
    m.remember('a', [
      read('repo_commits', {}, '{"commits":[]}'),
      // O levantamento diz quais dias faltam lançar: depois de gravar, já não vale.
      read('horas_levantar_atividade', {}, '{"dias":[]}'),
      read('horas_resumo', {}, '[]'),
    ])
    m.invalidate()
    expect(m.recall('a').map((r) => r.name)).toEqual(['repo_commits'])
    now = 31 * 60_000
    expect(m.recall('a')).toEqual([])
  })

  it('limita o tamanho e fica com o mais novo', () => {
    const m = new ToolMemory()
    m.remember(
      'a',
      [1, 2, 3].map((i) => read('ler_arquivo', { i }, 'x'.repeat(50_000) + i)),
    )
    const kept = m.recall('a')
    expect(kept.at(-1)?.input).toEqual({ i: 3 })
    expect(kept.reduce((n, r) => n + r.output.length, 0)).toBeLessThanOrEqual(120_000)
  })

  it('volta para a conversa antes da última resposta do assistente', () => {
    const messages = [
      { role: 'user' as const, content: 'o que fiz?' },
      { role: 'assistant' as const, content: 'Fez X.' },
      { role: 'user' as const, content: 'detalha' },
    ]
    const out = withRecall(messages, [read('repo_commits', {}, '{}')])
    expect(out.map((m) => m.role)).toEqual(['user', 'assistant', 'tool', 'assistant', 'user'])
    expect(withRecall(messages.slice(0, 1), [read('repo_commits', {}, '{}')])).toHaveLength(1)
  })
})

describe('situação das horas nas instruções', () => {
  it('diz até quando cada projeto está lançado e as fontes ligadas', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'ds-ctx-'))
    try {
      const hours = new HoursService(() => root)
      expect(await hoursContext(hours, [], '2026-12-15')).toBe('')
      const p = await hours.saveProject({
        name: 'Coopanest',
        billing: 'fixed',
        sources: ['Repositories', 'velho'],
      })
      await hours.addEntry(p.id, { date: '2026-12-14', title: 'x' }, 'user')
      await hours.saveProject({ name: 'Site', billing: 'fixed' })
      const text = await hoursContext(hours, ['Repositories'], '2026-12-15')
      // Além do último dia, os dias úteis do mês (até hoje) que ainda não têm lançamento no projeto.
      expect(text).toContain(
        '"Coopanest" · lançado até 2026-12-14 · faltam em 2026-12: 01, 02, 03, 04, 07, 08, 09, 10, 11, 15 · fontes: Repositories · fonte não autorizada nos Ajustes: velho',
      )
      expect(text).toContain('"Site" · sem lançamentos · SEM repositório ligado')
      for (const day of ['01', '02', '03', '04', '07', '08', '09', '10', '11'])
        await hours.addEntry(p.id, { date: `2026-12-${day}`, title: 'x' }, 'user')
      expect(await hoursContext(hours, ['Repositories'], '2026-12-15')).toContain(
        'lançado até 2026-12-14 · faltam em 2026-12: 15 ·',
      )
      await hours.addEntry(p.id, { date: '2026-12-15', title: 'x' }, 'user')
      expect(await hoursContext(hours, ['Repositories'], '2026-12-15')).toContain(
        'lançado até 2026-12-15 · 2026-12 em dia ·',
      )
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
