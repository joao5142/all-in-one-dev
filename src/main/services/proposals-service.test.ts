import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { newProposal } from '../../shared/proposals'
import { ProposalsService } from './proposals-service'

describe('ProposalsService', () => {
  let root: string
  let service: ProposalsService
  let changes: number
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'devsuite-propostas-'))
    service = new ProposalsService(() => root)
    changes = 0
    service.onExternalChange = () => changes++
  })
  afterEach(() => rm(root, { recursive: true, force: true }))

  it('rascunho do assistente: número novo, sempre rascunho, avisa a tela', async () => {
    const first = { ...newProposal([]), title: 'Aprovada', status: 'approved' as const }
    await service.save({ version: 1, proposals: [first] })
    const draft = await service.addDraft({ title: 'Portal', status: 'approved', client: 'ClienteA' })
    expect(draft.status).toBe('draft')
    expect(draft.number).not.toBe(first.number)
    expect(changes).toBe(1)
    const disk = JSON.parse(await readFile(path.join(root, 'Propostas', 'propostas.json'), 'utf8'))
    expect(disk.proposals.map((p: { title: string }) => p.title)).toEqual(['Portal', 'Aprovada'])
  })

  it('gravação da tela com lista antiga não apaga o rascunho que ela não viu', async () => {
    const mine = { ...newProposal([]), title: 'Minha' }
    await service.save({ version: 1, proposals: [mine] })
    const seen = await service.loadForUi()
    const draft = await service.addDraft({ title: 'Do assistente' })
    // A tela ainda tem só "Minha" e grava uma edição.
    const after = await service.save({
      version: 1,
      proposals: [{ ...seen.proposals[0], title: 'Minha (editada)' }],
    })
    expect(after.proposals.map((p) => p.title)).toEqual(['Do assistente', 'Minha (editada)'])
    // Depois de a tela carregar e o usuário apagar o rascunho, ele sai de verdade.
    await service.loadForUi()
    const final = await service.save({
      version: 1,
      proposals: after.proposals.filter((p) => p.id !== draft.id),
    })
    expect(final.proposals.map((p) => p.title)).toEqual(['Minha (editada)'])
  })
})
