import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { LIBRARY_AREAS, parentOf, type LibraryArea, type LibraryNode } from '@shared/library'
import type { BackupStatus, LibraryInfo } from '@shared/ipc'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { persistStorage } from '@/lib/persist-storage'
import { useNav } from '@/app/nav-store'

interface LibraryState {
  info: LibraryInfo | null
  trees: Partial<Record<LibraryArea, LibraryNode>>
  /** Pastas abertas na árvore, por área. */
  expanded: Record<LibraryArea, string[]>
  /** Pasta selecionada em cada área (destino de "novo" e "salvar"). */
  currentFolder: Record<LibraryArea, string>

  loadInfo: () => Promise<void>
  chooseRoot: () => Promise<void>
  confirmRoot: () => Promise<void>
  chooseBackup: () => Promise<void>
  runBackup: () => Promise<void>
  disableBackup: () => Promise<void>
  refresh: (area: LibraryArea) => Promise<void>
  toggle: (area: LibraryArea, path: string, open?: boolean) => void
  setCurrentFolder: (area: LibraryArea, path: string) => void

  createFolder: (area: LibraryArea, parent: string, name: string) => Promise<string | null>
  createFile: (area: LibraryArea, parent: string, name: string, content?: string) => Promise<string | null>
  rename: (area: LibraryArea, path: string, name: string) => Promise<string | null>
  move: (area: LibraryArea, path: string, targetFolder: string) => Promise<string | null>
  trash: (area: LibraryArea, path: string) => Promise<boolean>
}

const emptyByArea = <T>(value: () => T) =>
  Object.fromEntries(LIBRARY_AREAS.map((a) => [a, value()])) as Record<LibraryArea, T>

/** Executa uma ação de arquivo, mostra o erro e atualiza a árvore. */
async function run<T>(area: LibraryArea, action: () => Promise<T>): Promise<T | null> {
  try {
    const result = await action()
    await useLibrary.getState().refresh(area)
    return result
  } catch (err) {
    toast.error(errorMessage(err))
    return null
  }
}

export const useLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      info: null,
      trees: {},
      expanded: emptyByArea<string[]>(() => []),
      currentFolder: emptyByArea(() => ''),

      loadInfo: async () => {
        set({ info: await api.library.info() })
      },

      chooseRoot: async () => {
        const info = await api.library.chooseRoot()
        if (!info) return
        // Tarefas, snippets e floresta moram na biblioteca: recarrega para ler os da pasta nova.
        window.location.reload()
      },

      confirmRoot: async () => {
        set({ info: await api.library.confirmRoot() })
      },

      chooseBackup: async () => {
        try {
          const backup = await api.backup.choose()
          if (!backup) return
          set({ info: get().info && { ...get().info!, backup } })
          reportBackup(backup)
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },

      runBackup: async () => {
        const backup = await api.backup.run()
        set({ info: get().info && { ...get().info!, backup } })
        reportBackup(backup)
      },

      disableBackup: async () => {
        const backup = await api.backup.disable()
        set({ info: get().info && { ...get().info!, backup } })
        toast.info('Backup automático desligado.')
      },

      refresh: async (area) => {
        try {
          const tree = await api.library.tree(area)
          set({ trees: { ...get().trees, [area]: tree } })
        } catch (err) {
          toast.error(errorMessage(err))
        }
      },

      toggle: (area, path, open) => {
        const list = get().expanded[area]
        const isOpen = list.includes(path)
        const next = open ?? !isOpen
        if (next === isOpen) return
        set({
          expanded: { ...get().expanded, [area]: next ? [...list, path] : list.filter((p) => p !== path) },
        })
      },

      setCurrentFolder: (area, path) => set({ currentFolder: { ...get().currentFolder, [area]: path } }),

      createFolder: async (area, parent, name) => {
        const path = await run(area, () => api.library.create(area, parent, name, 'folder'))
        if (path) {
          get().toggle(area, parent, true)
          get().setCurrentFolder(area, path)
        }
        return path
      },

      createFile: async (area, parent, name, content = '') => {
        const path = await run(area, () => api.library.create(area, parent, name, 'file', content))
        if (path) get().toggle(area, parent, true)
        return path
      },

      rename: async (area, path, name) => {
        const next = await run(area, () => api.library.rename(area, path, name))
        if (next) afterPathChange(area, path, next)
        return next
      },

      move: async (area, path, targetFolder) => {
        const next = await run(area, () => api.library.move(area, path, targetFolder))
        if (next) {
          get().toggle(area, targetFolder, true)
          afterPathChange(area, path, next)
        }
        return next
      },

      trash: async (area, path) => {
        const ok = (await run(area, () => api.library.trash(area, path).then(() => true))) ?? false
        if (ok && (get().currentFolder[area] === path || get().currentFolder[area].startsWith(path + '/'))) {
          get().setCurrentFolder(area, parentOf(path))
        }
        return ok
      },
    }),
    {
      name: 'library-ui',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ expanded: s.expanded, currentFolder: s.currentFolder }),
      // Áreas novas (ex.: Wiki) não existem no que foi salvo antes: completa com o padrão.
      merge: (saved, current) => {
        const s = (saved ?? {}) as Partial<Pick<LibraryState, 'expanded' | 'currentFolder'>>
        return {
          ...current,
          expanded: { ...current.expanded, ...s.expanded },
          currentFolder: { ...current.currentFolder, ...s.currentFolder },
        }
      },
    },
  ),
)

function reportBackup(b: BackupStatus): void {
  if (b.lastError) toast.error(`Backup falhou: ${b.lastError}`)
  else toast.success(b.lastCopied ? `Backup feito: ${b.lastCopied} arquivo(s) copiado(s).` : 'Backup em dia.')
}

/** Mantém pastas abertas, seleção e recentes apontando para o caminho novo. */
function afterPathChange(area: LibraryArea, from: string, to: string): void {
  const state = useLibrary.getState()
  const remap = (p: string) => (p === from || p.startsWith(from + '/') ? to + p.slice(from.length) : p)
  useLibrary.setState({
    expanded: { ...state.expanded, [area]: state.expanded[area].map(remap) },
    currentFolder: { ...state.currentFolder, [area]: remap(state.currentFolder[area]) },
  })
  useNav.getState().renameRecent(area, from, to)
  window.dispatchEvent(new CustomEvent<PathChange>(PATH_CHANGED, { detail: { area, from, to } }))
}

export const PATH_CHANGED = 'library:path-changed'
export interface PathChange {
  area: LibraryArea
  from: string
  to: string
}

/** Encontra um nó pelo caminho. */
export function findNode(root: LibraryNode | undefined, path: string): LibraryNode | undefined {
  if (!root) return undefined
  if (root.path === path) return root
  for (const child of root.children ?? []) {
    if (child.path === path) return child
    if (child.kind === 'folder' && path.startsWith(child.path + '/')) return findNode(child, path)
  }
  return undefined
}

/** Lista plana de arquivos de uma árvore (para a paleta de comandos). */
export function flattenFiles(root: LibraryNode | undefined): LibraryNode[] {
  if (!root) return []
  const out: LibraryNode[] = []
  const walk = (n: LibraryNode) => {
    for (const c of n.children ?? []) {
      if (c.kind === 'file') out.push(c)
      else walk(c)
    }
  }
  walk(root)
  return out
}
