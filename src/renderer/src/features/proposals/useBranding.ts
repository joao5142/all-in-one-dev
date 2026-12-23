import { useEffect, useState } from 'react'
import { DEFAULT_BRANDING, type HoursBranding } from '@shared/hours'
import { api } from '@/lib/api'

/** Marca e dados de quem presta o serviço: os mesmos do relatório das Horas. */
export function useBranding(): HoursBranding {
  const [branding, setBranding] = useState<HoursBranding>(DEFAULT_BRANDING)
  useEffect(() => {
    const load = () =>
      void api.hours
        .config()
        .then((c) => setBranding(c.branding))
        .catch(() => undefined)
    load()
    return api.hours.onChanged(load)
  }, [])
  return branding
}

/** A cor da marca e o nome partido no último ponto: "joao" e ".dev", que sai colorido. */
export function brandParts({ brand, accent }: HoursBranding): { color: string; start: string; end: string } {
  const dot = brand.lastIndexOf('.')
  return {
    color: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '#4338ca',
    start: dot > 0 ? brand.slice(0, dot) : brand,
    end: dot > 0 ? brand.slice(dot) : '',
  }
}
