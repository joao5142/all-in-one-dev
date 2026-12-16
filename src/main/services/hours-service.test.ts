import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HoursService } from './hours-service'

describe('HoursService', () => {
  let root: string
  let hours: HoursService

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'devsuite-horas-'))
    hours = new HoursService(() => root)
  })
  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('começa vazio e cria projetos em pastas próprias', async () => {
    expect((await hours.getConfig()).projects).toEqual([])
    const a = await hours.saveProject({ name: 'Acme Rio', billing: 'fixed' })
    expect(a).toMatchObject({ folder: 'Acme Rio', billing: 'fixed', fixedAmount: null })
    await expect(hours.saveProject({ name: 'acme rio' })).rejects.toThrow(/Já existe/)

    const renamed = await hours.saveProject({ id: a.id, name: 'Acme', fixedAmount: '5.000,00' })
    expect(renamed).toMatchObject({ name: 'Acme', folder: 'Acme Rio', fixedAmount: 5000 })
  })

  it('grava cada mês em um arquivo e lista os meses', async () => {
    const p = await hours.saveProject({ name: 'Acme Rio' })
    await hours.addEntry(p.id, { date: '2026-11-10', title: 'Valor glosado', minutes: 480 }, 'user')
    await hours.addEntry(p.id, { date: '2026-11-09', title: 'Compose local', minutes: 480 }, 'claude')
    await hours.addEntry(p.id, { date: '2026-12-01', title: 'Dezembro' }, 'user')

    expect(await readdir(path.join(root, 'Horas', 'Acme Rio'))).toEqual(['2026-11.json', '2026-12.json'])
    const november = await hours.getMonth(p.id, '2026-11')
    expect(november.map((e) => e.title)).toEqual(['Compose local', 'Valor glosado'])
    expect(november[0].origin).toBe('claude')
    expect(await hours.listMonths(p.id)).toEqual([
      { month: '2026-12', entries: 1, minutes: 0 },
      { month: '2026-11', entries: 2, minutes: 960 },
    ])
  })

  it('editar muda só o que foi enviado e move de arquivo quando o mês muda', async () => {
    const p = await hours.saveProject({ name: 'Site' })
    const e = await hours.addEntry(p.id, { date: '2026-11-30', title: 'Demonstrativo' }, 'user')
    const withDetails = await hours.updateEntry(
      p.id,
      e.id,
      { details: 'Mostrando cpf\n\nSeparando impostos' },
      'claude',
    )
    expect(withDetails).toMatchObject({ title: 'Demonstrativo', origin: 'user', lastEditor: 'claude' })

    await hours.updateEntry(p.id, e.id, { date: '2026-12-01' }, 'user')
    expect(await hours.getMonth(p.id, '2026-11')).toEqual([])
    expect((await hours.getMonth(p.id, '2026-12'))[0].details).toContain('Separando impostos')
    expect(await readdir(path.join(root, 'Horas', 'Site'))).toEqual(['2026-12.json'])

    await hours.removeEntry(p.id, e.id)
    expect(await hours.listMonths(p.id)).toEqual([])
    await expect(hours.removeEntry(p.id, e.id)).rejects.toThrow(/não encontrado/)
  })

  it('várias gravações ao mesmo tempo não se perdem', async () => {
    const p = await hours.saveProject({ name: 'Site' })
    await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        hours.addEntry(
          p.id,
          { date: `2026-11-${String(i + 1).padStart(2, '0')}`, title: `dia ${i + 1}` },
          'user',
        ),
      ),
    )
    expect(await hours.getMonth(p.id, '2026-11')).toHaveLength(12)
  })

  it('não grava por cima de um arquivo quebrado', async () => {
    const p = await hours.saveProject({ name: 'Site' })
    await hours.addEntry(p.id, { date: '2026-11-09', title: 'ok' }, 'user')
    const file = path.join(root, 'Horas', 'Site', '2026-11.json')
    await writeFile(file, '{ quebrado')
    await expect(hours.addEntry(p.id, { date: '2026-11-10', title: 'novo' }, 'user')).rejects.toThrow(
      /JSON válido/,
    )
    expect(await readFile(file, 'utf8')).toBe('{ quebrado')
  })

  it('acha projeto por nome e não sai da pasta Horas', async () => {
    const p = await hours.saveProject({ name: 'Acme Rio' })
    expect((await hours.findProject('acme rio')).id).toBe(p.id)
    await expect(hours.findProject('Outro')).rejects.toThrow(/Projetos existentes: Acme Rio/)
    for (const folder of ['..\\..\\fora', '../fora', '..']) {
      expect(path.dirname(hours.projectDir({ ...p, folder }))).toBe(path.join(root, 'Horas'))
    }
  })

  it('registra o último uso do MCP', async () => {
    expect(await hours.mcpStatus()).toEqual({ lastSeenAt: null, client: null })
    await hours.touchMcp('claude-desktop')
    expect((await hours.mcpStatus()).client).toBe('claude-desktop')
  })
})
