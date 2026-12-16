import { create } from 'zustand'
import type { UpdateInfo } from '@shared/updates'
import { api } from '@/lib/api'
import { toast } from '@/lib/toast'

interface UpdatesState {
  info: UpdateInfo | null
  check: () => Promise<void>
  install: () => Promise<void>
  setAuto: (on: boolean) => Promise<void>
}

export const useUpdates = create<UpdatesState>((set) => ({
  info: null,
  check: async () => set({ info: await api.updates.check() }),
  install: () => api.updates.install(),
  setAuto: async (on) => set({ info: await api.updates.setAuto(on) }),
}))

/** Liga a tela ao estado da atualização. Avisa uma vez quando uma versão nova fica pronta. */
export function startUpdates(): () => void {
  let announced: string | null = null
  const apply = (info: UpdateInfo): void => {
    useUpdates.setState({ info })
    const { state } = info
    if (state.status === 'ready' && announced !== state.version) {
      announced = state.version
      toast.action(
        `Versão ${state.version} pronta. Reinicie para atualizar.`,
        'Reiniciar',
        () => void api.updates.install(),
      )
    }
  }
  void api.updates.info().then(apply)
  return api.updates.onChanged(apply)
}
