import { useState } from 'react'
import { ChevronRight, Copy } from 'lucide-react'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { typeOf, type Json } from '@/lib/json-tools'

const VALUE_COLOR: Record<string, string> = {
  string: 'text-syn-string',
  number: 'text-syn-number',
  boolean: 'text-syn-keyword',
  null: 'text-syn-null',
}

/** Árvore recolhível de um valor JSON. Clique no ícone copia o valor do nó. */
export function JsonTree({ data }: { data: Json }) {
  return (
    <div className="font-mono text-xs leading-6" role="tree">
      <Node value={data} name={null} depth={0} defaultOpen />
    </div>
  )
}

function Node({
  value,
  name,
  depth,
  defaultOpen = false,
}: {
  value: Json
  name: string | null
  depth: number
  defaultOpen?: boolean
}) {
  const t = typeOf(value)
  const isBranch = t === 'object' || t === 'array'
  const [open, setOpen] = useState(defaultOpen || depth < 1)
  const entries: Array<[string, Json]> = isBranch
    ? t === 'array'
      ? (value as Json[]).map((v, i) => [String(i), v])
      : Object.entries(value as Record<string, Json>)
    : []
  const summary = t === 'array' ? `lista · ${entries.length}` : `objeto · ${entries.length} chaves`

  return (
    <div role="treeitem" aria-expanded={isBranch ? open : undefined}>
      <div
        className="group flex items-center gap-1 whitespace-nowrap rounded-sm hover:bg-surface-2/60"
        style={{ paddingLeft: depth * 16 }}
      >
        {isBranch ? (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-label={open ? 'Recolher' : 'Expandir'}
            className="text-ink-muted"
          >
            <ChevronRight size={12} className={cn('transition-transform', open && 'rotate-90')} />
          </button>
        ) : (
          <span className="w-3" />
        )}
        {name !== null && (
          <>
            <span className="text-syn-key">{name}</span>
            <span className="text-ink-faint">:</span>
          </>
        )}
        {isBranch ? (
          <span className="text-ink-muted">{summary}</span>
        ) : (
          <span className={VALUE_COLOR[t]}>{t === 'string' ? JSON.stringify(value) : String(value)}</span>
        )}
        <button
          type="button"
          aria-label="Copiar valor"
          title="Copiar valor"
          onClick={() => void copyText(typeof value === 'string' ? value : JSON.stringify(value, null, 2))}
          className="ml-1 text-ink-faint opacity-0 hover:text-ink group-hover:opacity-100"
        >
          <Copy size={11} />
        </button>
      </div>
      {isBranch &&
        open &&
        entries.slice(0, 500).map(([k, v]) => <Node key={k} name={k} value={v} depth={depth + 1} />)}
      {isBranch && open && entries.length > 500 && (
        <div className="text-ink-faint" style={{ paddingLeft: (depth + 1) * 16 }}>
          … mais {entries.length - 500} itens
        </div>
      )}
    </div>
  )
}
