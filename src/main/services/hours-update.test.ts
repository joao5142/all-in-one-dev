import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MockLanguageModelV4 } from 'ai/test'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { fallbackText, typicalMinutes, updatePeriod } from '../../shared/hours-update'
import { HoursService } from './hours-service'
import { draftHoursUpdate, writeHoursUpdate } from './hours-update'

describe('período e dia típico', () => {
  it('começa no dia seguinte ao último lançamento', () => {
    expect(updatePeriod('2026-12-14', '2026-12-22')).toEqual({ since: '2026-12-15', until: '2026-12-22' })
    expect(updatePeriod('2026-11-30', '2026-12-02')).toEqual({ since: '2026-12-01', until: '2026-12-02' })
  })
  it('sem lançamentos começa no início do mês; nunca volta mais de 62 dias', () => {
    expect(updatePeriod(null, '2026-12-22').since).toBe('2026-12-01')
    expect(updatePeriod('2026-01-10', '2026-12-22').since).toBe('2026-10-22')
  })
  it('em dia: o período fica vazio', () => {
    const p = updatePeriod('2026-12-22', '2026-12-22')
    expect(p.since > p.until).toBe(true)
  })
  it('dia típico é a mediana, em meias horas; sem histórico 8 h', () => {
    expect(typicalMinutes([])).toBe(480)
    expect(typicalMinutes([420, 480, 440, null, 360])).toBe(450)
  })
  it('sem assistente, o título vem do primeiro commit e a descrição lista o dia', () => {
    const t = fallbackText(
      ['[web] feat(lista): filtro por situação', '[web] filtro por situação', '[api] test: busca'],
      [],
    )
    expect(t.title).toBe('Filtro por situação')
    expect(t.details).toBe('- filtro por situação\n- busca')
  })
})

describe('draftHoursUpdate e writeHoursUpdate', () => {
  let base: string
  let hours: HoursService
  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'ds-upd-'))
    hours = new HoursService(() => path.join(base, 'lib'))
  })
  afterEach(() => rm(base, { recursive: true, force: true }))

  it('levanta os dias depois do último lançamento, só com o que tem atividade', async () => {
    const dir = path.join(base, 'coop-web')
    await mkdir(dir, { recursive: true })
    execFileSync('git', ['init', '-q', '-b', 'main', dir])
    const git = (args: string[], date: string) =>
      execFileSync('git', ['-C', dir, ...args], {
        env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00`, GIT_COMMITTER_DATE: `${date}T12:00:00` },
      })
    git(['config', 'user.email', 'eu@joao.dev'], '2026-12-01')
    git(['config', 'user.name', 'João'], '2026-12-01')
    let n = 0
    for (const [date, msg] of [
      ['2026-12-14', 'feat: antes do período'],
      ['2026-12-15', 'feat: filtro de associados'],
      ['2026-12-15', 'test: busca'],
      ['2026-12-17', 'fix: importação'],
    ]) {
      await writeFile(path.join(dir, `f${n++}.txt`), msg)
      git(['add', '.'], date)
      git(['commit', '-q', '-m', msg], date)
    }
    const project = await hours.saveProject({
      name: 'Coopanest',
      billing: 'hourly',
      hourlyRate: 100,
      sources: ['coop-web'],
    })
    await hours.addEntry(project.id, { date: '2026-12-14', title: 'x', minutes: 420 }, 'user')
    const { draft, activity } = await draftHoursUpdate({
      hours,
      project,
      today: '2026-12-18',
      repos: [{ name: 'coop-web', path: dir }],
      claudeCode: null,
      gitIdentities: ['eu@joao.dev'],
    })
    expect(draft.lastEntry).toBe('2026-12-14')
    expect([draft.since, draft.until]).toEqual(['2026-12-15', '2026-12-18'])
    expect(draft.sources).toEqual([{ kind: 'git', label: 'coop-web', count: 3 }])
    expect(draft.days.map((d) => [d.date, d.minutes, d.commits])).toEqual([
      ['2026-12-15', 420, 2],
      ['2026-12-17', 420, 1],
    ])

    // O modelo só escreve texto; datas que não vieram do levantamento são descartadas.
    let prompt = ''
    const model = new MockLanguageModelV4({
      doGenerate: async (options) => {
        prompt = JSON.stringify(options.prompt)
        return {
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                dias: [
                  { data: '2026-12-15', titulo: 'Filtro de associados', descricao: '- Filtro\n- Testes' },
                  { data: '2026-12-16', titulo: 'Inventado', descricao: '- nada' },
                  {
                    data: '2026-12-17',
                    titulo: 'Chave sk-or-v1-0123456789abcdef0123456789abcdef',
                    descricao: '',
                  },
                ],
              }),
            },
          ],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: {
            inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 1, text: 1, reasoning: 0 },
          },
          warnings: [],
        }
      },
    })
    const written = await writeHoursUpdate({ model, modelName: 'teste', projectName: 'Coopanest', activity })
    expect(prompt).toContain('filtro de associados')
    expect(prompt).not.toContain('antes do período')
    expect(written.days.map((d) => d.date)).toEqual(['2026-12-15', '2026-12-17'])
    expect(written.days[1].title).not.toContain('0123456789abcdef')
  })

  it('em dia: nada a levantar', async () => {
    const project = await hours.saveProject({ name: 'Api', billing: 'hourly', hourlyRate: 1 })
    await hours.addEntry(project.id, { date: '2026-12-18', title: 'x', minutes: 60 }, 'user')
    const { draft } = await draftHoursUpdate({
      hours,
      project,
      today: '2026-12-18',
      repos: [],
      claudeCode: null,
    })
    expect(draft.days).toEqual([])
    expect(draft.sources).toEqual([])
  })
})
