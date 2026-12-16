import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Lock, Pencil, Plus, ShieldAlert } from 'lucide-react'
import { databaseLabel, ENGINE_LABEL, ENV_LABEL, type SqlConnection } from '@shared/sql'
import { cn } from '@/lib/cn'
import { focusConnection, useConnectionGroups } from '../sql-connections'
import { ENV_DOT, isInsecure } from '../sql-ui'

/**
 * Pílula do cabeçalho: ambiente, banco e motor da aba aberta. Clicar abre a
 * lista de conexões para trocar, editar ou cadastrar outra.
 */
export function ConnectionPicker({
  conn,
  database,
  onEdit,
  onNew,
}: {
  conn: SqlConnection | null
  database: string
  onEdit: (c: SqlConnection) => void
  onNew: () => void
}) {
  const groups = useConnectionGroups()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [open])

  if (groups.length === 0) return null
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Trocar de conexão"
        onClick={() => setOpen((o) => !o)}
        className="flex h-8 max-w-[360px] items-center gap-2 rounded-full border border-line bg-surface-1 pl-3 pr-2 text-[13px] hover:border-ink-faint"
      >
        {conn ? (
          <>
            <span className={cn('h-2 w-2 flex-none rounded-full', ENV_DOT[conn.env])} />
            <span className="font-semibold">{ENV_LABEL[conn.env]}</span>
            <span className="min-w-0 truncate font-mono text-xs">
              {databaseLabel(conn, database) || conn.host}
            </span>
            <span className="flex-none rounded-sm bg-surface-2 px-1.5 py-px font-mono text-[11px] text-ink-muted">
              {ENGINE_LABEL[conn.engine]}
            </span>
            {isInsecure(conn) && (
              <span title="Sem SSL: senha e dados passam abertos pela rede" className="text-warn">
                <ShieldAlert size={13} />
              </span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">Escolha uma conexão</span>
        )}
        <ChevronDown
          size={14}
          className={cn('flex-none text-ink-muted transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Conexões"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation()
              setOpen(false)
            }
          }}
          className="absolute left-0 top-[calc(100%+6px)] z-30 max-h-[70vh] w-[340px] overflow-y-auto rounded-xl border border-line bg-surface-1 p-1.5 shadow-xl"
        >
          {groups.map(([project, list]) => (
            <div key={project} className="mb-1">
              <div className="px-2.5 pb-0.5 pt-1.5 text-[11.5px] font-semibold text-ink-muted">{project}</div>
              {list.map((c) => (
                <div
                  key={c.id}
                  className={cn(
                    'group flex items-center gap-1 rounded-lg pr-1',
                    c.id === conn?.id ? 'bg-hue/10' : 'hover:bg-surface-2',
                  )}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      focusConnection(c)
                      setOpen(false)
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[13px]"
                  >
                    <span className={cn('h-2 w-2 flex-none rounded-full', ENV_DOT[c.env])} />
                    <span className="flex-none">{ENV_LABEL[c.env]}</span>
                    <span className="min-w-0 truncate font-mono text-xs text-ink-muted">
                      {databaseLabel(c) || c.host}
                    </span>
                    <span className="flex-1" />
                    {c.lockByDefault && <Lock size={11} className="flex-none text-ink-faint" />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Editar ${c.project} ${ENV_LABEL[c.env]}`}
                    onClick={() => {
                      setOpen(false)
                      onEdit(c)
                    }}
                    className="rounded-sm p-1 text-ink-faint opacity-0 hover:text-ink group-hover:opacity-100 focus:opacity-100"
                  >
                    <Pencil size={12} />
                  </button>
                </div>
              ))}
            </div>
          ))}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onNew()
            }}
            className="mt-1 flex w-full items-center gap-2 border-t border-surface-2 px-2.5 pb-1 pt-2 text-left text-[13px] text-hue"
          >
            <Plus size={13} /> Nova conexão
          </button>
        </div>
      )}
    </div>
  )
}
