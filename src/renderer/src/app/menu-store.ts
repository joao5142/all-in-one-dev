import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { uid } from '@/lib/id'
import { persistStorage } from '@/lib/persist-storage'
import { toast, useToasts } from '@/lib/toast'
import { MENU_TOOLS, NAME_MAX, cleanGroups, defaultGroups, type MenuGroup } from './menu-groups'
import type { ToolId } from './tools'

export * from './menu-groups'

interface MenuState {
  /** Guarda o que saiu, não o que ficou: tela nova de uma versão futura já nasce no menu. */
  hidden: ToolId[]
  groups: MenuGroup[]
  /** Grupos recolhidos na lateral (ids). */
  collapsed: string[]
  hide: (id: ToolId) => void
  show: (id: ToolId) => void
  showAll: () => void
  toggleGroup: (id: string) => void
  renameGroup: (id: string, name: string) => void
  setGroups: (groups: MenuGroup[]) => void
}

/** Só telas que existem e podem sair do menu, sem repetição. */
export function cleanHidden(saved: unknown): ToolId[] {
  if (!Array.isArray(saved)) return []
  return MENU_TOOLS.map((t) => t.id).filter((id) => saved.includes(id))
}

/** O que aparece na lateral, e onde. Esconder não apaga nada: Ctrl+K e os atalhos continuam abrindo a tela. */
export const useMenu = create<MenuState>()(
  persist(
    (set, get) => ({
      hidden: [],
      groups: defaultGroups(),
      collapsed: [],
      hide: (id) => set({ hidden: cleanHidden([...get().hidden, id]) }),
      show: (id) => set({ hidden: get().hidden.filter((h) => h !== id) }),
      showAll: () => set({ hidden: [] }),
      toggleGroup: (id) => {
        const { collapsed } = get()
        set({ collapsed: collapsed.includes(id) ? collapsed.filter((c) => c !== id) : [...collapsed, id] })
      },
      renameGroup: (id, name) => {
        const clean = name.trim().slice(0, NAME_MAX)
        if (clean) set({ groups: get().groups.map((g) => (g.id === id ? { ...g, name: clean } : g)) })
      },
      setGroups: (groups) => set({ groups }),
    }),
    {
      name: 'menu',
      storage: persistStorage,
      version: 1,
      partialize: (s) => ({ hidden: s.hidden, groups: s.groups, collapsed: s.collapsed }),
      merge: (saved, current) => {
        const s = saved as Partial<MenuState> | undefined
        const groups = cleanGroups(s?.groups)
        return {
          ...current,
          hidden: cleanHidden(s?.hidden),
          groups,
          collapsed: Array.isArray(s?.collapsed)
            ? groups.map((g) => g.id).filter((id) => s.collapsed!.includes(id))
            : [],
        }
      },
    },
  ),
)

let lastUndo = ''

/** Aplica uma mudança de ordem ou de grupo, com um Desfazer. `false` se nada mudou. */
export function arrange(next: MenuGroup[], message: string): boolean {
  const { groups, setGroups } = useMenu.getState()
  if (next === groups) return false
  setGroups(next)
  // Só o último Desfazer vale: um antigo levaria junto as mudanças feitas depois dele.
  useToasts.getState().dismiss(lastUndo)
  toast.action(message, 'Desfazer', () => useMenu.getState().setGroups(groups))
  lastUndo = useToasts.getState().items.at(-1)?.id ?? ''
  return true
}

export const newGroup = (name: string): MenuGroup => ({ id: uid('menu-'), name, tools: [] })

/** O menu está como veio? (Só a ordem e os grupos; esconder é à parte.) */
export const isDefaultMenu = (groups: MenuGroup[]): boolean =>
  JSON.stringify(groups) === JSON.stringify(defaultGroups())
