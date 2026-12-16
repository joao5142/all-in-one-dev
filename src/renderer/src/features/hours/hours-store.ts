import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  monthOf,
  type EntryInput,
  type HoursBranding,
  type HoursConfig,
  type HoursEntry,
  type HoursProject,
  type McpInfo,
  type MonthInfo,
  type ProjectInput,
} from '@shared/hours'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'
import { localDay } from '@/lib/time'

export type HoursView = 'table' | 'calendar'

interface HoursState {
  config: HoursConfig | null
  projectId: string | null
  /** AAAA-MM em exibição. */
  month: string
  view: HoursView
  entries: HoursEntry[]
  months: MonthInfo[]
  selectedId: string | null
  mcp: McpInfo | null
  /** Data sugerida para o próximo lançamento rápido (o calendário altera). */
  draftDate: string | null
  /** Muda a cada pedido de "lançar agora" vindo de outra tela; a tabela foca a linha de inserção. */
  quickAddNonce: number

  /** Lê tudo do disco de novo. Chamado ao abrir e quando os arquivos mudam por fora. */
  load: () => Promise<void>
  selectProject: (id: string) => Promise<void>
  setMonth: (month: string) => Promise<void>
  setView: (view: HoursView) => void
  select: (id: string | null) => void
  setDraftDate: (date: string | null) => void
  /** Abre a tabela no mês da data e foca a linha de inserção rápida. */
  requestQuickAdd: (date: string) => Promise<void>
  saveProject: (input: ProjectInput) => Promise<HoursProject | null>
  removeProject: (id: string) => Promise<void>
  saveBranding: (input: Partial<HoursBranding>) => Promise<void>
  addEntry: (input: EntryInput) => Promise<HoursEntry | null>
  updateEntry: (id: string, input: EntryInput) => Promise<HoursEntry | null>
  removeEntry: (id: string) => Promise<void>
}

/** Só a última leitura pedida vale; respostas atrasadas são descartadas. */
let loadSeq = 0

/**
 * Estado da tela de Horas. Os dados em si moram em arquivos (via `api.hours`);
 * aqui fica uma cópia do que está na tela. Só projeto e visão escolhidos são
 * lembrados entre uma abertura e outra.
 */
export const useHours = create<HoursState>()(
  persist(
    (set, get) => {
      /** Roda uma alteração; em caso de erro avisa e devolve `null`. */
      const attempt = async <T>(task: () => Promise<T>): Promise<T | null> => {
        try {
          return await task()
        } catch (err) {
          toast.error(errorMessage(err))
          return null
        }
      }

      const loadMonth = async (): Promise<void> => {
        const { projectId, month } = get()
        const seq = ++loadSeq
        if (!projectId) {
          set({ entries: [], months: [], selectedId: null })
          return
        }
        const [entries, months] = await Promise.all([
          api.hours.month(projectId, month),
          api.hours.months(projectId),
        ])
        if (seq !== loadSeq) return
        const selectedId = entries.some((e) => e.id === get().selectedId) ? get().selectedId : null
        set({ entries, months, selectedId })
      }

      return {
        config: null,
        projectId: null,
        month: monthOf(localDay()),
        view: 'table',
        entries: [],
        months: [],
        selectedId: null,
        mcp: null,
        draftDate: null,
        quickAddNonce: 0,

        load: async () => {
          await attempt(async () => {
            const [config, mcp] = await Promise.all([api.hours.config(), api.hours.mcpInfo()])
            const current = get().projectId
            const projectId = config.projects.some((p) => p.id === current)
              ? current
              : (config.projects.find((p) => p.status === 'active')?.id ?? config.projects[0]?.id ?? null)
            set({ config, mcp, projectId })
            await loadMonth()
          })
        },

        selectProject: async (id) => {
          set({ projectId: id, selectedId: null, draftDate: null })
          await attempt(loadMonth)
        },
        setMonth: async (month) => {
          set({ month, selectedId: null, draftDate: null })
          await attempt(loadMonth)
        },
        setView: (view) => set({ view }),
        select: (id) => set({ selectedId: id }),
        setDraftDate: (date) => set({ draftDate: date }),
        requestQuickAdd: async (date) => {
          const month = monthOf(date)
          const changed = month !== get().month
          set({ view: 'table', draftDate: date, quickAddNonce: get().quickAddNonce + 1, month })
          if (changed) await attempt(loadMonth)
        },

        saveProject: (input) =>
          attempt(async () => {
            const project = await api.hours.saveProject(input)
            const config = await api.hours.config()
            set({ config })
            if (!input.id) await get().selectProject(project.id)
            return project
          }),

        removeProject: async (id) => {
          await attempt(async () => {
            await api.hours.removeProject(id)
            set({ projectId: null })
            await get().load()
          })
        },

        saveBranding: async (input) => {
          await attempt(async () => {
            const branding = await api.hours.saveBranding(input)
            const config = get().config
            if (config) set({ config: { ...config, branding } })
          })
        },

        addEntry: (input) =>
          attempt(async () => {
            const { projectId } = get()
            if (!projectId) throw new Error('Crie um projeto primeiro.')
            const entry = await api.hours.addEntry(projectId, input)
            // Se a data cai em outro mês, a tela vai junto para o lançamento não "sumir".
            set({ month: monthOf(entry.date), draftDate: null })
            await loadMonth()
            return entry
          }),

        updateEntry: (id, input) =>
          attempt(async () => {
            const { projectId } = get()
            if (!projectId) return null
            const entry = await api.hours.updateEntry(projectId, id, input)
            set({ month: monthOf(entry.date) })
            await loadMonth()
            return entry
          }),

        removeEntry: async (id) => {
          await attempt(async () => {
            const { projectId } = get()
            if (!projectId) return
            await api.hours.removeEntry(projectId, id)
            await loadMonth()
          })
        },
      }
    },
    {
      name: 'hours-ui',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ projectId: s.projectId, view: s.view }),
    },
  ),
)

export const currentProject = (s: HoursState): HoursProject | null =>
  s.config?.projects.find((p) => p.id === s.projectId) ?? null
