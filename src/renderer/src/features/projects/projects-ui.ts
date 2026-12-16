/** Constantes e regras pequenas da tela de Projetos. */
import { type RepoStatus } from '@shared/projects'

export const ALL = ''

export const STALE_DAYS = 30

export const REVIEW_DAYS = 60

export const DAY = 86_400_000

/** Campo de texto sem largura: quem usa escolhe (`w-full`, `w-[170px]`, `flex-1`). */
export const INPUT =
  'h-[34px] rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] outline-hidden focus:border-ink-faint'

export const isStale = (r: RepoStatus): boolean =>
  !!r.lastCommit && Date.now() - new Date(r.lastCommit.date).getTime() > STALE_DAYS * DAY
