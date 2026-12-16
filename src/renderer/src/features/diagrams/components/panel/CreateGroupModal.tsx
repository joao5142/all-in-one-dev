import React, { useEffect, useState } from 'react'

interface CreateGroupModalProps {
  open: boolean
  onClose: () => void
  onCreate: (opts: { name: string; color: string; width: number; height: number }) => void
}

const PRESET_COLORS = [
  '#f59e6b',
  '#ec4899',
  '#8b5cf6',
  '#6366f1',
  '#06b6d4',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#3b82f6',
  '#64748b',
]

export const CreateGroupModal: React.FC<CreateGroupModalProps> = ({ open, onClose, onCreate }) => {
  const [name, setName] = useState('')
  const [color, setColor] = useState(PRESET_COLORS[0])
  const [width, setWidth] = useState(700)
  const [height, setHeight] = useState(500)

  useEffect(() => {
    if (open) {
      setName('')
      setColor(PRESET_COLORS[0])
      setWidth(700)
      setHeight(500)
    }
  }, [open])

  if (!open) return null

  const handleCreate = () => {
    const trimmed = name.trim() || 'Grupo'
    onCreate({ name: trimmed, color, width, height })
    onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
      <div className="bg-surface-1 rounded-lg shadow-xl w-[380px] p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-ink font-semibold text-base mb-4">Novo grupo</h2>

        <label className="flex flex-col gap-1 mb-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Nome</span>
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Cooperados"
            className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate()
              if (e.key === 'Escape') onClose()
            }}
          />
        </label>

        <label className="flex flex-col gap-1 mb-3">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Cor</span>
          <div className="flex items-center gap-2 flex-wrap">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                title={c}
                className={
                  'w-7 h-7 rounded-sm border transition ' +
                  (color === c ? 'ring-2 ring-indigo-400 border-surface-1' : 'border-line')
                }
                style={{ background: c }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-8 h-8 p-0 border border-line rounded-sm cursor-pointer"
              title="Cor customizada"
            />
          </div>
        </label>

        <div className="grid grid-cols-2 gap-3 mb-4">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Largura</span>
            <input
              type="number"
              min={100}
              step={10}
              value={width}
              onChange={(e) => setWidth(parseInt(e.target.value, 10) || 0)}
              className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Altura</span>
            <input
              type="number"
              min={100}
              step={10}
              value={height}
              onChange={(e) => setHeight(parseInt(e.target.value, 10) || 0)}
              className="w-full px-2 py-1.5 text-sm border border-line rounded-sm focus:outline-hidden focus:ring-2 focus:ring-indigo-500/50"
            />
          </label>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-3 py-1.5 text-xs rounded-sm border border-line text-ink hover:bg-surface-2"
          >
            Cancelar
          </button>
          <button
            onClick={handleCreate}
            className="px-3 py-1.5 text-xs rounded-sm bg-indigo-600 text-on-accent hover:brightness-110"
          >
            Criar grupo
          </button>
        </div>
      </div>
    </div>
  )
}
