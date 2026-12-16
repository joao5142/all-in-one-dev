import { baseName, validateName } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { confirm, prompt } from '@/components/ui/dialogs'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useLibrary } from '@/platform/library/library-store'
import { useDiagramDoc } from './diagram-doc-store'
import { DIAGRAM_EXT, diagramTitle, parseDiagram, serializeDiagram } from './lib/diagram-file'
import { useDiagramStore } from './store/diagramStore'

const AREA = 'diagramas'

const currentJson = (): string => serializeDiagram(useDiagramStore.getState().exportSnapshot())

export function isDiagramDirty(): boolean {
  const { savedJson } = useDiagramDoc.getState()
  const { tables } = useDiagramStore.getState()
  return savedJson === null ? tables.length > 0 : currentJson() !== savedJson
}

async function confirmDiscard(): Promise<boolean> {
  if (!isDiagramDirty()) return true
  return confirm({
    title: 'Descartar alterações?',
    message: 'O diagrama atual tem alterações que não foram salvas na biblioteca.',
    confirmLabel: 'Descartar',
    danger: true,
  })
}

/** Salva na biblioteca (Diagramas). Sem arquivo aberto, ou com `asNew`, pergunta o nome. */
export async function saveDiagram(asNew = false): Promise<void> {
  const doc = useDiagramDoc.getState()
  const json = currentJson()
  try {
    if (doc.path && !asNew) {
      await api.library.write(AREA, doc.path, json)
      doc.setDoc(doc.path, json)
      toast.success('Diagrama salvo')
      return
    }
    const folder = useLibrary.getState().currentFolder[AREA]
    const name = await prompt({
      title: folder ? `Salvar diagrama em "${folder}"` : 'Salvar diagrama na biblioteca',
      label: 'Nome do diagrama',
      defaultValue: doc.path ? `${diagramTitle(baseName(doc.path))} cópia` : 'Novo diagrama',
      confirmLabel: 'Salvar',
      validate: validateName,
    })
    if (!name) return
    const created = await useLibrary.getState().createFile(AREA, folder, `${name}${DIAGRAM_EXT}`, json)
    if (created) {
      doc.setDoc(created, json)
      useNav.getState().touchRecent(AREA, created)
      toast.success(`Salvo em Diagramas/${created}`)
    }
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

export async function openDiagramFromLibrary(path: string): Promise<void> {
  if (path === useDiagramDoc.getState().path) return
  if (!(await confirmDiscard())) return
  try {
    const text = await api.library.read(AREA, path)
    const snapshot = parseDiagram(text)
    useDiagramStore.getState().loadSnapshot(snapshot)
    if (snapshot.mode) useDiagramStore.getState().setMode(snapshot.mode)
    useDiagramDoc.getState().setDoc(path, currentJson())
    useNav.getState().touchRecent(AREA, path)
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

/** Abre um .json do SqlDraw de qualquer lugar do computador (vira um diagrama não salvo). */
export async function openDiagramFromDisk(): Promise<void> {
  if (!(await confirmDiscard())) return
  const [file] = await api.files.open([{ name: 'Diagrama (JSON)', extensions: ['json'] }])
  if (!file) return
  try {
    useDiagramStore.getState().loadSnapshot(parseDiagram(file.content))
    useDiagramDoc.getState().setDoc(null, null)
    toast.info('Diagrama importado. Use Salvar para guardá-lo na biblioteca.')
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

export async function newDiagram(): Promise<void> {
  if (!(await confirmDiscard())) return
  useDiagramStore.getState().resetDiagram()
  useDiagramDoc.getState().setDoc(null, null)
}

export async function copyExport(kind: 'sql' | 'dbml'): Promise<void> {
  const store = useDiagramStore.getState()
  const text = kind === 'sql' ? store.exportToSql() : store.exportToDbml()
  try {
    await navigator.clipboard.writeText(text)
    toast.success(`${kind.toUpperCase()} copiado`)
  } catch {
    toast.error('Não foi possível copiar.')
  }
}

export function sendExportToCode(kind: 'sql' | 'dbml'): void {
  const store = useDiagramStore.getState()
  useNav.getState().send({
    to: 'code',
    content: kind === 'sql' ? store.exportToSql() : store.exportToDbml(),
    format: kind === 'sql' ? 'sql' : 'text',
  })
}
