import { createJSONStorage, type StateStorage } from 'zustand/middleware'
import { api } from './api'

/**
 * Adaptador do `persist` do Zustand que grava em arquivos JSON no userData
 * (via processo principal), em vez do localStorage.
 *
 * As gravações de cada chave esperam um instante (300 ms) e só a última vai
 * para o disco: digitar num arquivo grande não grava o estado a cada tecla.
 */
const WRITE_DELAY_MS = 300
const pending = new Map<string, { value: string; timer: ReturnType<typeof setTimeout> }>()

function write(name: string): void {
  const item = pending.get(name)
  if (!item) return
  pending.delete(name)
  void api.kv.set(name, item.value)
}

/** Leituras do disco ainda em andamento (estado salvo das telas sendo restaurado). */
const reading = new Set<Promise<unknown>>()

function read(name: string): Promise<string | null> {
  const p = api.kv.get(name)
  reading.add(p)
  void p.finally(() => reading.delete(p)).catch(() => {})
  return p
}

/**
 * Resolve quando o estado salvo de todas as telas já criadas foi restaurado.
 * As ferramentas são carregadas sob demanda: a tela espera isto antes de
 * aparecer, para não começar vazia (ex.: a Wiki reabrir a última nota).
 */
export async function storesReady(): Promise<void> {
  while (reading.size > 0) await Promise.allSettled([...reading])
  // o persist aplica o valor lido em seguida, ainda nesta volta
  await new Promise((r) => setTimeout(r, 0))
}

const kvStorage: StateStorage = {
  getItem: (name) => (pending.has(name) ? pending.get(name)!.value : read(name)),
  setItem: (name, value) => {
    const current = pending.get(name)
    if (current) clearTimeout(current.timer)
    pending.set(name, { value, timer: setTimeout(() => write(name), WRITE_DELAY_MS) })
  },
  removeItem: (name) => {
    pending.delete(name)
    return api.kv.set(name, 'null')
  },
}

// Ao fechar a janela, grava o que ainda estava esperando.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    for (const name of [...pending.keys()]) write(name)
  })
}

export const persistStorage = createJSONStorage(() => kvStorage)
