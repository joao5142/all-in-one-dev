import { useEffect, useState } from 'react'
import type { RepoStatus } from '@shared/projects'
import { api } from '@/lib/api'

const STALE_MS = 10 * 60_000
/** Olhar o git de todas as pastas leva um instante: espera a tela aparecer antes. */
const DELAY_MS = 1200

let last: { at: number; repos: RepoStatus[] } = { at: 0, repos: [] }

/** Repositórios cadastrados em Projetos com commits que ainda não foram enviados. */
export function useUnpushed(active: boolean): RepoStatus[] {
  const [repos, setRepos] = useState(last.repos)
  useEffect(() => {
    if (!active || Date.now() - last.at < STALE_MS) return
    let current = true
    const timer = setTimeout(() => {
      void (async () => {
        const config = await api.projects.config()
        const found = config.groups.some((g) => g.folders.length > 0) ? await api.projects.scan() : []
        last = { at: Date.now(), repos: found.filter((r) => r.upstream && r.ahead > 0) }
        if (current) setRepos(last.repos)
      })().catch(() => undefined)
    }, DELAY_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [active])
  return repos
}
