import { useState, type ReactNode } from 'react'
import {
  Binary,
  CalendarClock,
  Clock,
  FileDiff,
  Fingerprint,
  Hash,
  KeyRound,
  Link2,
  Lock,
  Regex,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/cn'
import { PasswordPanel } from './utilities/PasswordPanel'
import { JwtPanel, Base64Panel, UrlPanel, UuidPanel, HashPanel } from './utilities/codecs'
import { RegexPanel, CronPanel, TimePanel } from './utilities/patterns'
import { EnvPanel } from './utilities/EnvPanel'

type UtilId = 'password' | 'jwt' | 'base64' | 'url' | 'uuid' | 'regex' | 'cron' | 'hash' | 'time' | 'env'

const UTILS: Array<[UtilId, string, LucideIcon]> = [
  ['password', 'Gerador de senha', Lock],
  ['jwt', 'JWT', KeyRound],
  ['base64', 'Base64', Binary],
  ['url', 'URL encode', Link2],
  ['uuid', 'UUID', Fingerprint],
  ['regex', 'Regex', Regex],
  ['cron', 'Cron', CalendarClock],
  ['hash', 'Hash', Hash],
  ['time', 'Timestamp', Clock],
  ['env', 'Comparar .env', FileDiff],
]

/** Utilitários do dia a dia. Tudo roda no computador; nada daqui é salvo, vai para o backup ou para o assistente. */
export function UtilitiesView() {
  const [current, setCurrent] = useState<UtilId>('password')
  const Panel = PANELS[current]
  return (
    <div className="flex min-h-0 flex-1">
      <nav
        aria-label="Utilitários"
        className="flex w-[210px] flex-none flex-col gap-px border-r border-line p-2.5"
      >
        {UTILS.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-current={current === id ? 'page' : undefined}
            onClick={() => setCurrent(id)}
            className={cn(
              'flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px]',
              current === id
                ? 'bg-hue/10 font-semibold text-ink'
                : 'text-ink-muted hover:bg-surface-2/60 hover:text-ink',
            )}
          >
            <Icon size={15} className={current === id ? 'text-hue' : 'text-ink-faint'} />
            {label}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto px-7 py-5">
        <div className="mx-auto flex max-w-[860px] flex-col gap-4">
          <Panel />
        </div>
      </div>
    </div>
  )
}

const PANELS: Record<UtilId, () => ReactNode> = {
  password: PasswordPanel,
  jwt: JwtPanel,
  base64: Base64Panel,
  url: UrlPanel,
  uuid: UuidPanel,
  regex: RegexPanel,
  cron: CronPanel,
  hash: HashPanel,
  time: TimePanel,
  env: EnvPanel,
}
