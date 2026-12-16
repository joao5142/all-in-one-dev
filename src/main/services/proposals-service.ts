import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  PROPOSALS_FILE,
  PROPOSALS_FOLDER,
  PROPOSALS_PDF_FOLDER,
  newProposal,
  normalizeProposals,
  proposalFileName,
  type Proposal,
  type ProposalsFile,
} from '../../shared/proposals'

/** Lê e grava `Propostas/propostas.json` dentro da biblioteca (entra no backup). */
export class ProposalsService {
  private queue: Promise<unknown> = Promise.resolve()
  /**
   * Rascunhos criados pelo assistente que a tela ainda não carregou. A tela
   * grava a lista inteira; sem isto, uma gravação dela apagaria o rascunho novo.
   */
  private readonly unseen = new Set<string>()
  /** Avisa a tela que a lista mudou por fora (rascunho do assistente). */
  onExternalChange: () => void = () => undefined

  constructor(private readonly getRoot: () => string) {}

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task)
    this.queue = next.catch(() => undefined)
    return next
  }

  private async write(data: ProposalsFile): Promise<ProposalsFile> {
    await fs.mkdir(this.dir(), { recursive: true })
    const tmp = `${this.file()}.tmp`
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8')
    await fs.rename(tmp, this.file())
    return data
  }

  dir(): string {
    return path.join(this.getRoot(), PROPOSALS_FOLDER)
  }

  private file(): string {
    return path.join(this.dir(), PROPOSALS_FILE)
  }

  async load(): Promise<ProposalsFile> {
    try {
      return normalizeProposals(JSON.parse(await fs.readFile(this.file(), 'utf8')))
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { version: 1, proposals: [] }
      throw new Error('Não consegui ler Propostas/propostas.json. Confira o arquivo antes de continuar.', {
        cause: err,
      })
    }
  }

  /** Leitura da tela: a partir daqui ela conhece todos os rascunhos do assistente. */
  async loadForUi(): Promise<ProposalsFile> {
    return this.enqueue(async () => {
      const file = await this.load()
      this.unseen.clear()
      return file
    })
  }

  /**
   * Grava a lista inteira vinda da tela (conferida de novo aqui), uma gravação
   * por vez, sem deixar arquivo pela metade. Rascunhos do assistente que a tela
   * ainda não viu são mantidos.
   */
  save(raw: unknown): Promise<ProposalsFile> {
    return this.enqueue(async () => {
      const data = normalizeProposals(raw)
      if (this.unseen.size > 0) {
        const ids = new Set(data.proposals.map((p) => p.id))
        const disk = await this.load().catch(() => ({ version: 1 as const, proposals: [] }))
        const keep = disk.proposals.filter((p) => this.unseen.has(p.id) && !ids.has(p.id))
        data.proposals = [...keep, ...data.proposals]
        for (const id of ids) this.unseen.delete(id)
      }
      return this.write(data)
    })
  }

  /** Rascunho novo feito pelo assistente. Nunca altera uma proposta que já existe. */
  addDraft(fields: Partial<Proposal>): Promise<Proposal> {
    return this.enqueue(async () => {
      const file = await this.load()
      const base = newProposal(file.proposals)
      const draft = normalizeProposals({
        proposals: [
          {
            ...base,
            ...fields,
            id: base.id,
            number: base.number,
            status: 'draft',
            hoursProjectId: null,
            approvedPdf: null,
          },
        ],
      }).proposals[0]
      if (!draft) throw new Error('Rascunho inválido.')
      await this.write({ version: 1, proposals: [draft, ...file.proposals] })
      this.unseen.add(draft.id)
      this.onExternalChange()
      return draft
    })
  }

  /** Onde fica a cópia do PDF de uma proposta aprovada. Devolve [caminho completo, caminho relativo]. */
  approvedPdfPath(p: Pick<Proposal, 'number' | 'title'>): [string, string] {
    const rel = `${PROPOSALS_PDF_FOLDER}/${proposalFileName(p)}.pdf`
    return [path.join(this.dir(), rel), rel]
  }
}
