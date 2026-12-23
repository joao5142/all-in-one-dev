import { create } from 'zustand'
import { duplicateProposal, newProposal, newStep, type Proposal, type ProposalStep } from '@shared/proposals'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'

const SAVE_MS = 500

interface ProposalsState {
  loaded: boolean
  proposals: Proposal[]
  /** Aberta na folha; `null` mostra a lista. */
  activeId: string | null
  /** Há alteração ainda não gravada em disco. */
  dirty: boolean
  load: () => Promise<void>
  select: (id: string | null) => void
  create: () => void
  duplicate: (id: string) => void
  remove: (id: string) => void
  patch: (id: string, patch: Partial<Proposal>) => void
  patchStep: (id: string, stepId: string, patch: Partial<ProposalStep>) => void
  addStep: (id: string) => void
  removeStep: (id: string, stepId: string) => void
  moveStep: (id: string, stepId: string, delta: -1 | 1) => void
  flush: () => Promise<void>
  /** Grava o pendente e relê do disco (a lista mudou por fora). */
  reload: () => Promise<void>
}

let timer: number | undefined
let listening = false

/** Propostas: a lista inteira fica em memória e é gravada em Propostas/propostas.json pouco depois de cada mudança. */
export const useProposals = create<ProposalsState>()((set, get) => {
  const touch = (proposals: Proposal[], extra: Partial<ProposalsState> = {}) => {
    set({ proposals, dirty: true, ...extra })
    window.clearTimeout(timer)
    timer = window.setTimeout(() => void get().flush(), SAVE_MS)
  }
  const edit = (id: string, fn: (p: Proposal) => Proposal) =>
    touch(get().proposals.map((p) => (p.id === id ? { ...fn(p), updatedAt: new Date().toISOString() } : p)))

  return {
    loaded: false,
    proposals: [],
    activeId: null,
    dirty: false,

    load: async () => {
      // Rascunho criado pelo assistente: aparece sem precisar reabrir a tela.
      if (!listening) api.proposals.onChanged(() => void get().reload())
      listening = true
      try {
        const file = await api.proposals.load()
        // O que foi editado antes de terminar de carregar continua valendo.
        if (get().dirty) return
        const activeId = file.proposals.some((p) => p.id === get().activeId) ? get().activeId : null
        set({ loaded: true, proposals: file.proposals, activeId })
      } catch (err) {
        toast.error(errorMessage(err))
      }
    },

    select: (activeId) => set({ activeId }),

    create: () => {
      const p = newProposal(get().proposals)
      touch([p, ...get().proposals], { activeId: p.id })
    },

    duplicate: (id) => {
      const source = get().proposals.find((p) => p.id === id)
      if (!source) return
      const copy = duplicateProposal(source, get().proposals)
      touch([copy, ...get().proposals], { activeId: copy.id })
    },

    remove: (id) => {
      const rest = get().proposals.filter((p) => p.id !== id)
      touch(rest, { activeId: get().activeId === id ? null : get().activeId })
    },

    patch: (id, patch) => edit(id, (p) => ({ ...p, ...patch })),
    patchStep: (id, stepId, patch) =>
      edit(id, (p) => ({ ...p, steps: p.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)) })),
    addStep: (id) => edit(id, (p) => ({ ...p, steps: [...p.steps, newStep()] })),
    removeStep: (id, stepId) => edit(id, (p) => ({ ...p, steps: p.steps.filter((s) => s.id !== stepId) })),
    moveStep: (id, stepId, delta) =>
      edit(id, (p) => {
        const from = p.steps.findIndex((s) => s.id === stepId)
        const to = from + delta
        if (from < 0 || to < 0 || to >= p.steps.length) return p
        const steps = [...p.steps]
        ;[steps[from], steps[to]] = [steps[to], steps[from]]
        return { ...p, steps }
      }),

    flush: async () => {
      window.clearTimeout(timer)
      if (!get().dirty) return
      const sent = get().proposals
      try {
        await api.proposals.save({ version: 1, proposals: sent })
        // Só marca como salvo se nada mudou enquanto gravava.
        if (get().proposals === sent) set({ dirty: false })
      } catch (err) {
        toast.error(errorMessage(err))
      }
    },

    reload: async () => {
      await get().flush()
      await get().load()
    },
  }
})
