import { useNav } from '@/app/nav-store'
import { toast } from '@/lib/toast'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { remapPath, usePathChange } from '@/platform/library/usePathChange'
import { useTransfer } from '@/platform/library/useTransfer'
import { openDiagramFromLibrary } from './diagram-actions'
import { useDiagramDoc } from './diagram-doc-store'
import { DiagramCanvas } from './DiagramCanvas'
import { useDiagramStore } from './store/diagramStore'
import { MermaidTool } from './mermaid/MermaidTool'
import { isMermaidFile, useMermaid } from './mermaid/mermaid-store'

/** Ferramenta Diagramas: liga o editor do SqlDraw à biblioteca e ao "Enviar para". */
export function DiagramsTool() {
  const active = useNav((s) => s.tool) === 'diagrams'

  const mode = useMermaid((s) => s.mode)
  useOpenRequest('diagramas', (p) =>
    isMermaidFile(p) ? void useMermaid.getState().open(p) : void openDiagramFromLibrary(p),
  )
  usePathChange('diagramas', (from, to) => {
    const doc = useDiagramDoc.getState()
    const next = remapPath(doc.path, from, to)
    if (next !== doc.path) doc.setDoc(next, doc.savedJson)
    const mmd = useMermaid.getState()
    const moved = remapPath(mmd.path, from, to)
    if (moved !== mmd.path) mmd.setPath(moved)
  })
  useTransfer('diagrams', (t) => {
    const store = useDiagramStore.getState()
    const summary = t.format === 'dbml' ? store.importFromDbml(t.content) : store.importFromSql(t.content)
    if (summary.ok) {
      toast.success(`${summary.newTableCount} tabela(s) nova(s), ${summary.mergedTableCount} atualizada(s)`)
    } else {
      toast.error('Não encontrei tabelas nesse conteúdo.')
    }
  })

  // As duas abas ficam montadas: trocar de aba não perde o que estava aberto.
  return (
    <>
      <div className={mode === 'db' ? 'h-full' : 'hidden'}>
        <DiagramCanvas active={active && mode === 'db'} />
      </div>
      <div className={mode === 'mermaid' ? 'h-full' : 'hidden'}>
        <MermaidTool active={active && mode === 'mermaid'} />
      </div>
    </>
  )
}
