import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  newId,
  normalizeAccesses,
  secretFieldIn,
  type AccessEntry,
  type ProjectsConfig,
  type RepoStatus,
  type RunInfo,
} from '@shared/projects'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'

const MAX_OUTPUT = 40_000

interface ProjectsState {
  config: ProjectsConfig | null
  repos: RepoStatus[]
  runs: RunInfo[]
  scanning: boolean
  /** Quando foi o último levantamento (ms). */
  scannedAt: number
  load: () => Promise<void>
  scan: () => Promise<void>
  setConfig: (config: ProjectsConfig) => void
  run: (repo: string, commandId: string) => Promise<void>
  stop: (id: string) => void
  dismiss: (id: string) => void
}

let listening = false

/** Repositórios, comandos em execução e a configuração das pastas (que mora no processo principal). */
export const useProjects = create<ProjectsState>()((set, get) => ({
  config: null,
  repos: [],
  runs: [],
  scanning: false,
  scannedAt: 0,

  load: async () => {
    if (!listening) {
      listening = true
      api.projects.onRunEvent((event) => {
        const runs = get().runs
        if (event.type === 'start') set({ runs: [event.run, ...runs.filter((r) => r.id !== event.run.id)] })
        else if (event.type === 'output')
          set({
            runs: runs.map((r) =>
              r.id === event.id
                ? { ...r, output: (r.output + event.chunk).slice(-MAX_OUTPUT), url: event.url ?? r.url }
                : r,
            ),
          })
        else
          set({
            runs: runs.map((r) =>
              r.id === event.id ? { ...r, running: false, exitCode: event.exitCode } : r,
            ),
          })
      })
    }
    try {
      const [config, runs] = await Promise.all([api.projects.config(), api.projects.runs()])
      set({ config, runs })
      await get().scan()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  },

  scan: async () => {
    if (get().scanning) return
    set({ scanning: true })
    try {
      set({ repos: await api.projects.scan(), scannedAt: Date.now() })
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      set({ scanning: false })
    }
  },

  setConfig: (config) => {
    set({ config })
    void get().scan()
  },

  run: async (repo, commandId) => {
    try {
      await api.projects.run(repo, commandId)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  },
  stop: (id) => void api.projects.stop(id),
  dismiss: (id) => {
    set({ runs: get().runs.filter((r) => r.id !== id) })
    void api.projects.dismiss(id)
  },
}))

interface AccessesState {
  entries: AccessEntry[]
  /** Grava o acesso (novo ou alterado). Devolve a mensagem de erro, ou `null` se gravou. */
  save: (entry: Partial<AccessEntry> & { client: string }) => string | null
  remove: (id: string) => void
  markReviewed: (id: string, day: string) => void
}

/**
 * Mapa de acessos: onde cada senha está, nunca a senha. Fica nos dados da
 * biblioteca (entra no backup) e fora das pastas que o assistente lê.
 */
export const useAccesses = create<AccessesState>()(
  persist(
    (set, get) => ({
      entries: [],
      save: (entry) => {
        if (!entry.system?.trim()) return 'Informe o sistema.'
        const secret = secretFieldIn(entry)
        if (secret)
          return `O campo “${secret[0]}” ${secret[1]}. Aqui fica só ONDE a senha está (ex.: “Bitwarden › Cliente › AWS”).`
        const [clean] = normalizeAccesses([{ ...entry, id: entry.id || newId('a-') }])
        if (!clean) return 'Acesso inválido.'
        const entries = get().entries
        set({
          entries: entries.some((e) => e.id === clean.id)
            ? entries.map((e) => (e.id === clean.id ? clean : e))
            : [...entries, clean],
        })
        return null
      },
      remove: (id) => set({ entries: get().entries.filter((e) => e.id !== id) }),
      markReviewed: (id, day) =>
        set({ entries: get().entries.map((e) => (e.id === id ? { ...e, reviewedAt: day } : e)) }),
    }),
    {
      name: 'accesses',
      storage: persistStorage,
      version: 1,
      // O que vem do disco é conferido de novo (arquivo editado à mão, versão antiga).
      merge: (saved, current) => ({
        ...current,
        entries: normalizeAccesses((saved as Partial<AccessesState> | undefined)?.entries),
      }),
    },
  ),
)
