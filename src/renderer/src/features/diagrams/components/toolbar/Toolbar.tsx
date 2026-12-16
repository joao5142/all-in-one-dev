import React, { useState } from 'react'
import { useReactFlow } from '@xyflow/react'
import { useDiagramStore } from '../../store/diagramStore'
import { CreateGroupModal } from '../panel/CreateGroupModal'
import { baseName } from '@shared/library'
import { Button, IconButton } from '@/components/ui/Button'
import { useContextMenu } from '@/components/ui/context-menu'
import { PageHeader } from '@/components/ui/PageHeader'
import { Status } from '@/components/ui/Status'
import { toast } from '@/lib/toast'
import { useDiagramDoc } from '../../diagram-doc-store'
import {
  copyExport,
  isDiagramDirty,
  newDiagram,
  openDiagramFromDisk,
  saveDiagram,
  sendExportToCode,
} from '../../diagram-actions'
import { diagramTitle } from '../../lib/diagram-file'
import type { ExportFormat } from '../../lib/exportDiagram'
import { exportDiagram } from '../../lib/exportDiagram'

interface ToolbarProps {
  onOpenHistory?: () => void
}

export const Toolbar: React.FC<ToolbarProps> = ({ onOpenHistory }) => {
  const autoLayout = useDiagramStore((s) => s.autoLayout)
  const addGroup = useDiagramStore((s) => s.addGroup)
  const undo = useDiagramStore((s) => s.undo)
  const redo = useDiagramStore((s) => s.redo)
  const tableCount = useDiagramStore((s) => s.tables.length)
  const relationCount = useDiagramStore((s) => s.relationships.length)
  // Relê a cada mudança do diagrama para o "alterado" ficar certo.
  useDiagramStore((s) => s.tables)
  useDiagramStore((s) => s.relationships)
  useDiagramStore((s) => s.groups)
  useDiagramDoc((s) => s.savedJson)

  const { getNodes } = useReactFlow()

  const [groupModalOpen, setGroupModalOpen] = useState(false)
  const [savedFlash, setSavedFlash] = useState(false)
  const [exporting, setExporting] = useState<ExportFormat | null>(null)

  const docPath = useDiagramDoc((s) => s.path)

  const flashSaved = () => {
    setSavedFlash(true)
    window.setTimeout(() => setSavedFlash(false), 1500)
  }

  const handleCreateGroup = (opts: { name: string; color: string; width: number; height: number }) => {
    addGroup({
      id: 'group-' + Date.now(),
      name: opts.name,
      color: opts.color,
      tableIds: [],
      position: { x: 80, y: 80 },
      width: opts.width,
      height: opts.height,
    })
  }

  const handleSaveFile = async () => {
    await saveDiagram()
    flashSaved()
  }

  const saveTitle = docPath ? 'Salvar em Diagramas/' + docPath + ' (Ctrl+S)' : 'Salvar na biblioteca (Ctrl+S)'

  const handleExportImage = async (format: ExportFormat) => {
    setExporting(format)
    try {
      const pane = document.querySelector('.react-flow') as HTMLElement | null
      if (!pane) {
        toast.error('Canvas não encontrado.')
        return
      }
      const nodes = getNodes()
      const name = docPath ? diagramTitle(baseName(docPath)) : 'diagrama'
      await exportDiagram(pane, nodes, { format, fileName: name })
    } catch (err) {
      toast.error('Falha ao exportar: ' + (err instanceof Error ? err.message : String(err)))
    } finally {
      setExporting(null)
    }
  }

  const exportMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const busy = exporting !== null
    useContextMenu
      .getState()
      .show(Math.max(8, r.right - 220), r.bottom + 4, [
        { label: 'Imagem PNG', disabled: busy, onSelect: () => void handleExportImage('png') },
        { label: 'Imagem JPEG', disabled: busy, onSelect: () => void handleExportImage('jpeg') },
        { label: 'SVG (vetorial)', disabled: busy, onSelect: () => void handleExportImage('svg') },
        { label: 'PDF', disabled: busy, onSelect: () => void handleExportImage('pdf') },
        'separator',
        { label: 'Copiar SQL', onSelect: () => void copyExport('sql') },
        { label: 'Copiar DBML', onSelect: () => void copyExport('dbml') },
        { label: 'Enviar SQL para Código', onSelect: () => sendExportToCode('sql') },
        { label: 'Enviar DBML para Código', onSelect: () => sendExportToCode('dbml') },
      ])
  }

  const dirty = isDiagramDirty()
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

  return (
    <>
      <PageHeader
        title="Diagramas"
        context={
          <>
            <span
              className="max-w-[260px] truncate text-[13px] font-semibold"
              title={docPath ? 'Diagramas/' + docPath : undefined}
            >
              {docPath ? diagramTitle(baseName(docPath)) : 'Não salvo'}
            </span>
            <span className="text-xs text-ink-muted">
              {plural(tableCount, 'tabela', 'tabelas')} · {plural(relationCount, 'relação', 'relações')}
            </span>
            {savedFlash ? (
              <Status tone="ok">salvo</Status>
            ) : (
              dirty && <span className="text-xs text-warn">alterado</span>
            )}
          </>
        }
        actions={
          <>
            <IconButton label="Desfazer (Ctrl+Z)" className="h-8 w-8" onClick={undo}>
              <UndoIcon />
            </IconButton>
            <IconButton label="Refazer (Ctrl+Y)" className="h-8 w-8" onClick={redo}>
              <RedoIcon />
            </IconButton>
            <Button icon={exporting ? <Spinner /> : <ExportIcon />} onClick={exportMenu}>
              Exportar
            </Button>
            <Button variant="primary" onClick={handleSaveFile} title={saveTitle}>
              Salvar
            </Button>
          </>
        }
        menu={[
          { label: 'Novo diagrama', onSelect: () => void newDiagram() },
          { label: 'Abrir arquivo do computador', onSelect: () => void openDiagramFromDisk() },
          { label: 'Salvar uma cópia', onSelect: () => void saveDiagram(true) },
          'separator',
          { label: 'Organizar automaticamente', onSelect: autoLayout },
          { label: 'Novo grupo', onSelect: () => setGroupModalOpen(true) },
          ...(onOpenHistory ? [{ label: 'Histórico de alterações', onSelect: onOpenHistory }] : []),
        ]}
      />

      <CreateGroupModal
        open={groupModalOpen}
        onClose={() => setGroupModalOpen(false)}
        onCreate={handleCreateGroup}
      />
    </>
  )
}

const UndoIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M3 7v6h6" />
    <path d="M21 17a9 9 0 0 0-15-6.7L3 13" />
  </svg>
)

const RedoIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 7v6h-6" />
    <path d="M3 17a9 9 0 0 1 15-6.7L21 13" />
  </svg>
)

const ExportIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </svg>
)

const Spinner = () => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    className="animate-spin"
    fill="none"
    stroke="currentColor"
    strokeWidth="3"
    strokeLinecap="round"
  >
    <path d="M21 12a9 9 0 1 1-6.2-8.55" />
  </svg>
)
