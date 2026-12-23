import { baseName, parentOf, stripExt } from '@shared/library'
import { relativeTime } from '@/lib/time'
import { useNav } from '../nav-store'
import { toolHueStyle } from '../tool-hues'
import { toolByArea } from '../tools'
import { Section } from './Section'

const label = (path: string): string =>
  /\.(md|txt)$/i.test(path) ? stripExt(baseName(path)) : baseName(path)

/** Os últimos arquivos abertos, de qualquer ferramenta. */
export function Recents() {
  const recents = useNav((s) => s.recents)
  const openFile = useNav((s) => s.openFile)
  return (
    <Section title="Continuar de onde parou">
      {recents.length === 0 && (
        <p className="border-t border-line py-4 text-[13px] text-ink-muted">
          Os arquivos que você abrir aparecem aqui.
        </p>
      )}
      <ul>
        {recents.slice(0, 5).map((r) => {
          const tool = toolByArea(r.area)
          return (
            <li key={`${r.area}:${r.path}`} style={toolHueStyle(tool.id)} className="border-t border-line">
              <button
                type="button"
                onClick={() => openFile(r.area, r.path)}
                className="group flex min-h-[46px] w-full items-center gap-3 text-left text-[13px]"
              >
                <tool.icon size={17} aria-hidden="true" className="flex-none text-hue" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="group-hover:underline">{label(r.path)}</span>
                  <span className="text-ink-muted"> em {baseName(parentOf(r.path)) || tool.label}</span>
                </span>
                <span className="flex-none text-xs text-ink-muted">{relativeTime(r.openedAt)}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
