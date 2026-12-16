import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BackupService } from './backup-service'

describe('BackupService', () => {
  let base: string
  let source: string
  let target: string

  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'devsuite-backup-'))
    source = path.join(base, 'Dev Suite')
    target = path.join(base, 'backup', 'Dev Vision')
    await mkdir(path.join(source, 'Notas', 'Projetos', 'API'), { recursive: true })
    await writeFile(path.join(source, 'Notas', 'Projetos', 'API', 'ideias.md'), '# Ideias')
    await mkdir(path.join(source, '.devsuite'), { recursive: true })
    await writeFile(path.join(source, '.devsuite', 'tasks.json'), '{}')
  })

  afterEach(async () => {
    await rm(base, { recursive: true, force: true })
  })

  it('copia subpastas e dados ocultos, e na segunda vez só o que mudou', async () => {
    const backup = new BackupService(
      () => source,
      () => target,
    )
    const first = await backup.run()
    expect(first.error).toBeUndefined()
    expect(first.copied).toBe(2)
    expect(await readFile(path.join(target, 'Notas', 'Projetos', 'API', 'ideias.md'), 'utf8')).toBe(
      '# Ideias',
    )

    await writeFile(path.join(source, '.devsuite', 'tasks.json'), '{"tasks":[1]}')
    const second = await backup.run()
    expect(second.copied).toBe(1)
    expect(second.unchanged).toBe(1)
  })

  it('não apaga do backup o que foi excluído da biblioteca', async () => {
    const backup = new BackupService(
      () => source,
      () => target,
    )
    await backup.run()
    await rm(path.join(source, 'Notas', 'Projetos', 'API', 'ideias.md'))
    await backup.run()
    expect(await readFile(path.join(target, 'Notas', 'Projetos', 'API', 'ideias.md'), 'utf8')).toBe(
      '# Ideias',
    )
  })

  it('recusa destino dentro da biblioteca ou sem pasta', async () => {
    expect(BackupService.validateTarget(source, path.join(source, 'bk'))).toMatch(/dentro da biblioteca/)
    expect(
      (
        await new BackupService(
          () => source,
          () => null,
        ).run()
      ).error,
    ).toMatch(/Nenhuma pasta/)
  })
})
