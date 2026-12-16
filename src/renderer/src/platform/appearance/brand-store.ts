import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_BRAND, canBeWindowIcon, normalizeBrand, type BrandSettings } from '@shared/brand'
import { api } from '@/lib/api'
import { persistStorage } from '@/lib/persist-storage'

interface BrandState extends BrandSettings {
  update: (patch: Partial<BrandSettings>) => void
}

/** Logo do app. Fica nos dados da biblioteca (entra no backup). */
export const useBrand = create<BrandState>()(
  persist(
    (set, get) => ({
      ...DEFAULT_BRAND,
      update: (patch) => set(normalizeBrand({ ...get(), ...patch })),
    }),
    {
      name: 'brand',
      storage: persistStorage,
      version: 1,
      merge: (saved, current) => ({ ...current, ...normalizeBrand(saved) }),
    },
  ),
)

/** Marca do relatório das Horas (ex.: joao.dev): a logo padrão. */
export function useReportBrand(): string {
  const [brand, setBrand] = useState('')
  useEffect(() => {
    const load = () =>
      void api.hours
        .config()
        .then((c) => setBrand(c.branding.brand))
        .catch(() => undefined)
    load()
    return api.hours.onChanged(load)
  }, [])
  return brand
}

/** Ícone da janela e da bandeja: a imagem da logo, se o usuário pediu; senão o ícone do app. */
export function applyWindowIcon(): void {
  let last: string | null | undefined
  const sync = () => {
    const { mode, image, useAsIcon } = useBrand.getState()
    const next = mode === 'image' && useAsIcon && canBeWindowIcon(image) ? image : null
    if (next === last) return
    last = next
    void api.window.setIcon(next).catch(() => undefined)
  }
  const start = () => {
    sync()
    useBrand.subscribe(sync)
  }
  if (useBrand.persist.hasHydrated()) start()
  else useBrand.persist.onFinishHydration(start)
}
