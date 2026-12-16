import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { XmlNode } from '../lib/xml'

interface Props {
  node: XmlNode
  /** Caminhos com erro/aviso, para marcar os nós (ex.: /ans:mensagemTISS/ans:cabecalho). */
  issues: Map<string, 'error' | 'warning'>
  expandAll: boolean
  query: string
}

export function XmlTreeView({ node, issues, expandAll, query }: Props) {
  return (
    <div role="tree" className="font-mono text-xs leading-6">
      <Element
        node={node}
        path={`/${node.name}`}
        depth={0}
        issues={issues}
        expandAll={expandAll}
        query={query.toLowerCase()}
      />
    </div>
  )
}

function Element({
  node,
  path,
  depth,
  issues,
  expandAll,
  query,
}: Omit<Props, 'query'> & { path: string; depth: number; query: string }) {
  const [open, setOpen] = useState(expandAll || depth < 3)
  const children = node.children ?? []
  const elements = children.filter((c) => c.type === 'element')
  const text = children.find((c) => c.type === 'text')?.value
  const level = issues.get(path)
  const hit = query && (node.name?.toLowerCase().includes(query) || text?.toLowerCase().includes(query))
  const attrs = Object.entries(node.attrs ?? {})

  return (
    <div role="treeitem" aria-expanded={elements.length ? open : undefined}>
      <div
        className={cn('flex items-center gap-1 whitespace-nowrap rounded-sm px-1', hit && 'bg-tool-xml/15')}
        style={{ paddingLeft: depth * 16 }}
      >
        <button
          type="button"
          aria-label={open ? 'Recolher' : 'Expandir'}
          onClick={() => setOpen(!open)}
          className={cn('text-ink-muted', elements.length === 0 && 'invisible')}
        >
          <ChevronRight size={12} className={cn('transition-transform', open && 'rotate-90')} />
        </button>
        <span>
          <span className="text-tool-xml">&lt;{node.name}</span>
          {attrs.slice(0, 3).map(([k, v]) => (
            <span key={k}>
              <span className="text-syn-attr"> {k}</span>
              <span className="text-ink-faint">=</span>
              <span className="text-syn-string">"{v.length > 40 ? v.slice(0, 40) + '…' : v}"</span>
            </span>
          ))}
          <span className="text-tool-xml">&gt;</span>
        </span>
        {text && <span className="text-ink">{text.length > 80 ? text.slice(0, 80) + '…' : text}</span>}
        {level && (
          <span
            className={cn(
              'ml-2 font-sans text-[11px] font-semibold',
              level === 'error' ? 'text-danger' : 'text-warn',
            )}
          >
            ● {level === 'error' ? 'erro' : 'aviso'}
          </span>
        )}
      </div>
      {open &&
        elements.map((child, i) => (
          <Element
            key={i}
            node={child}
            path={`${path}/${child.name}`}
            depth={depth + 1}
            issues={issues}
            expandAll={expandAll}
            query={query}
          />
        ))}
    </div>
  )
}
