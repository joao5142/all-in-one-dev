import { useMemo, useState } from 'react'
import { Copy } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import {
  analyzeStructure,
  buildJsonSchema,
  buildTypeScript,
  byteSize,
  formatBytes,
  type Json,
} from '@/lib/json-tools'

type View = 'typescript' | 'schema'

/** Estatísticas do JSON + tipos gerados (TypeScript ou JSON Schema). */
export function JsonStructure({ data, raw }: { data: Json; raw: string }) {
  const [view, setView] = useState<View>('typescript')
  const stats = useMemo(() => analyzeStructure(data), [data])
  const generated = useMemo(
    () => (view === 'typescript' ? buildTypeScript(data) : JSON.stringify(buildJsonSchema(data), null, 2)),
    [data, view],
  )
  const cards: Array<[string, string | number]> = [
    ['Tamanho', formatBytes(byteSize(raw))],
    ['Valores', stats.total],
    ['Profundidade', stats.depth],
    ['Objetos', stats.types.object],
    ['Listas', stats.types.array],
    ['Textos', stats.types.string],
  ]

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-line bg-bg px-2.5 py-1.5">
            <div className="text-[11px] text-ink-muted">{label}</div>
            <div className="font-semibold">{value}</div>
          </div>
        ))}
      </div>
      {stats.keyFrequency.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {stats.keyFrequency.slice(0, 12).map(([k, n]) => (
            <span key={k} className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px]">
              {k} <span className="text-ink-muted">×{n}</span>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-1">
        {(['typescript', 'schema'] as View[]).map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => setView(v)}
            className={cn(
              'rounded-md px-2.5 py-1 text-xs',
              view === v ? 'bg-surface-3 font-semibold' : 'text-ink-muted',
            )}
          >
            {v === 'typescript' ? 'TypeScript' : 'JSON Schema'}
          </button>
        ))}
        <span className="flex-1" />
        <IconButton label="Copiar tipos" onClick={() => void copyText(generated)}>
          <Copy size={14} />
        </IconButton>
      </div>
      <pre className="max-h-[50vh] overflow-auto rounded-lg border border-line bg-bg p-3 font-mono text-xs leading-relaxed">
        {generated}
      </pre>
    </div>
  )
}
