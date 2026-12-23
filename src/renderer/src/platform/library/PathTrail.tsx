import { Fragment } from 'react'
import { Folder } from 'lucide-react'

/** "📁 Coopanest / 📁 Seeds / Nota": onde está o que se vê. */
export function PathTrail({ folder, name }: { folder: string; name: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[13px] text-ink-muted">
      {folder &&
        folder.split('/').map((part, i) => (
          <Fragment key={i}>
            <Folder size={14} aria-hidden="true" className="flex-none fill-hue/20 text-hue" />
            <span className="min-w-0 truncate">{part}</span>
            <span aria-hidden="true">/</span>
          </Fragment>
        ))}
      <span className="truncate font-medium text-ink">{name}</span>
    </span>
  )
}
