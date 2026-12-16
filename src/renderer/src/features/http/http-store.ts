import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  normalizeEnvironment,
  normalizeEnvironments,
  secretName,
  type HttpEnvironment,
  type HttpResponse,
} from '@shared/http'
import { looksSecret } from '@shared/projects'
import { persistStorage } from '@/lib/persist-storage'

interface EnvState {
  environments: HttpEnvironment[]
  activeId: string | null
  setActive: (id: string | null) => void
  /** Grava o ambiente. Devolve a mensagem de erro, ou `null` se gravou. */
  save: (env: HttpEnvironment) => string | null
  remove: (id: string) => void
}

const SECRET_NAME =
  /(token|senha|password|passwd|secret|segredo|api[_-]?key|apikey|chave|authorization|bearer)/i

/** Por que este valor não pode ficar escrito no ambiente (ou `null` se pode). */
export function plainValueProblem(name: string, value: string): string | null {
  if (!value || secretName(value)) return null
  const reason = looksSecret(value)
  if (reason) return `O valor de “${name}” ${reason}.`
  if (SECRET_NAME.test(name) && value.length >= 8 && !/^\{\{.*\}\}$/.test(value))
    return `“${name}” tem nome de segredo, e o valor está escrito aqui.`
  return null
}

/**
 * Ambientes do cliente HTTP. Ficam nos dados da biblioteca (entram no backup),
 * por isso não guardam segredo: um token é sempre "env:NOME" e o valor fica no
 * .env do app.
 */
export const useHttpEnvs = create<EnvState>()(
  persist(
    (set, get) => ({
      environments: [],
      activeId: null,
      setActive: (activeId) => set({ activeId }),
      save: (env) => {
        const clean = normalizeEnvironment(env)
        if (!clean) return 'Dê um nome ao ambiente.'
        for (const [name, value] of Object.entries(clean.vars)) {
          const problem = plainValueProblem(name, value)
          if (problem) return `${problem} Marque como segredo e guarde o valor no .env do app.`
        }
        const list = get().environments
        set({
          environments: list.some((e) => e.id === clean.id)
            ? list.map((e) => (e.id === clean.id ? clean : e))
            : [...list, clean],
          activeId: get().activeId ?? clean.id,
        })
        return null
      },
      remove: (id) => {
        const environments = get().environments.filter((e) => e.id !== id)
        set({
          environments,
          activeId: get().activeId === id ? (environments[0]?.id ?? null) : get().activeId,
        })
      },
    }),
    {
      name: 'http-environments',
      storage: persistStorage,
      version: 1,
      merge: (saved, current) => {
        const s = saved as Partial<EnvState> | undefined
        const environments = normalizeEnvironments(s?.environments)
        const activeId = environments.some((e) => e.id === s?.activeId)
          ? (s?.activeId ?? null)
          : (environments[0]?.id ?? null)
        return { ...current, environments, activeId }
      },
    },
  ),
)

export interface HistoryItem {
  id: number
  at: number
  name: string
  method: string
  environment: string
  response: HttpResponse
}

interface HistoryState {
  items: HistoryItem[]
  add: (item: Omit<HistoryItem, 'id' | 'at'>) => void
  clear: () => void
}

/**
 * Histórico da sessão: só na memória, some ao fechar o app. Guarda a resposta
 * (já sem os segredos) e nenhum cabeçalho da requisição.
 */
export const useHttpHistory = create<HistoryState>((set, get) => ({
  items: [],
  add: (item) =>
    set({
      items: [{ ...item, id: Date.now() + Math.random(), at: Date.now() }, ...get().items].slice(0, 30),
    }),
  clear: () => set({ items: [] }),
}))
