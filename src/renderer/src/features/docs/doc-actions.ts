import { baseName, parentOf, validateName } from '@shared/library'
import { confirm, prompt } from '@/components/ui/dialogs'
import { useLibrary } from '@/platform/library/library-store'
import { api } from '@/lib/api'
import { useDocs } from './docs-store'

const AREA = 'docs'

/** Título do documento: o nome do arquivo sem ".md". */
export const titleOf = (path: string): string => baseName(path).replace(/\.md$/i, '')

export async function renameDoc(path: string): Promise<void> {
  const name = await prompt({
    title: 'Renomear documento',
    label: 'Título (é o nome do arquivo)',
    defaultValue: titleOf(path),
    validate: validateName,
  })
  if (!name || name === titleOf(path)) return
  await useDocs.getState().flush()
  await useLibrary.getState().rename(AREA, path, /\.md$/i.test(name) ? name : `${name}.md`)
}

export async function duplicateDoc(path: string): Promise<void> {
  await useDocs.getState().flush()
  const text = await api.library.read(AREA, path)
  const copy = await useLibrary
    .getState()
    .createFile(AREA, parentOf(path), `${titleOf(path)} (cópia).md`, text)
  if (copy) await useDocs.getState().open(copy)
}

export async function deleteDoc(path: string): Promise<void> {
  const ok = await confirm({
    title: `Excluir "${titleOf(path)}"?`,
    message: 'O arquivo vai para a lixeira do sistema (dá para recuperar). As imagens em anexos ficam.',
    confirmLabel: 'Excluir',
    danger: true,
  })
  if (!ok) return
  if (useDocs.getState().active === path) {
    // Não regrava o arquivo que está indo para a lixeira.
    useDocs.setState({ active: null, saved: '', body: '', focus: false })
  }
  await useLibrary.getState().trash(AREA, path)
}
