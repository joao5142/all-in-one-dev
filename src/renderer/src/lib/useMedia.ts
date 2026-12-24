import { useSyncExternalStore } from 'react'

/** Acompanha uma media query, ex.: `useMedia('(max-width: 1119px)')`. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', notify)
      return () => media.removeEventListener('change', notify)
    },
    () => window.matchMedia(query).matches,
  )
}
