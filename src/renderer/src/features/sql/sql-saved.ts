import { baseName, validateName, type LibraryNode } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { prompt } from '@/components/ui/dialogs'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { useLibrary } from '@/platform/library/library-store'
import type { SqlConnection } from '@shared/sql'
import { useSql, type SqlTab } from './sql-store'

/**
 * Consultas salvas: arquivos .sql na biblioteca, em SQL/<projeto>/<nome>.sql.
 * São texto puro: abrem em qualquer editor e entram no backup.
 */
const AREA = 'sql'

/** Nome de pasta aceito pela biblioteca a partir do nome do projeto. */
export function projectFolder(project: string): string {
  const clean = project
    // eslint-disable-next-line no-control-regex -- tira caracteres de controle de propósito
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80)
  return clean || 'Sem projeto'
}

export const queryTitle = (path: string): string => baseName(path).replace(/\.sql$/i, '')

/** Salva a aba. Já salva: grava por cima. Nova (ou "salvar como"): pergunta o nome. */
export async function saveQuery(tab: SqlTab, conn: SqlConnection, asNew = false): Promise<void> {
  const lib = useLibrary.getState()
  try {
    if (tab.savedPath && !asNew) {
      await api.library.write(AREA, tab.savedPath, tab.sql)
      useSql.getState().updateTab(tab.id, { savedSql: tab.sql })
      toast.success('Consulta salva')
      return
    }
    const folder = projectFolder(conn.project)
    const name = await prompt({
      title: `Salvar consulta em "${folder}"`,
      label: 'Nome da consulta',
      defaultValue: tab.savedPath ? `${queryTitle(tab.savedPath)} cópia` : '',
      confirmLabel: 'Salvar',
      validate: validateName,
    })
    if (!name) return
    const tree = lib.trees[AREA] ?? (await api.library.tree(AREA))
    if (!tree.children?.some((n) => n.kind === 'folder' && n.name === folder))
      await api.library.create(AREA, '', folder, 'folder')
    const created = await lib.createFile(AREA, folder, `${name.replace(/\.sql$/i, '')}.sql`, tab.sql)
    if (!created) return
    useSql.getState().updateTab(tab.id, { savedPath: created, savedSql: tab.sql, title: queryTitle(created) })
    useNav.getState().touchRecent(AREA, created)
    await lib.refresh(AREA)
    toast.success(`Salva em SQL/${created}`)
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

/**
 * Abre uma consulta salva numa aba nova, na conexão do projeto dela: a da aba
 * atual se for do mesmo projeto, senão a primeira do projeto (ou a atual).
 */
export async function openSaved(path: string): Promise<void> {
  let sql: string
  try {
    sql = await api.library.read(AREA, path)
  } catch (err) {
    toast.error(errorMessage(err))
    return
  }
  const s = useSql.getState()
  if (!s.loaded) await s.load()
  const { connections, tabs, activeTab } = useSql.getState()
  const already = tabs.find((t) => t.savedPath === path)
  if (already) {
    useSql.getState().setActive(already.id)
    return
  }
  const folder = path.split('/')[0]
  const current = connections.find((c) => c.id === tabs.find((t) => t.id === activeTab)?.connId)
  const conn =
    (current && projectFolder(current.project) === folder ? current : undefined) ??
    connections.find((c) => projectFolder(c.project) === folder) ??
    current ??
    connections[0]
  if (!conn) {
    toast.error('Cadastre uma conexão para abrir a consulta.')
    return
  }
  // Consulta salva abre trancada: alterar é decisão sua, na hora.
  useSql.getState().openTab(conn, sql, undefined, { locked: true })
  const id = useSql.getState().activeTab
  if (id) useSql.getState().updateTab(id, { savedPath: path, savedSql: sql, title: queryTitle(path) })
  useNav.getState().touchRecent(AREA, path)
}

/** Consultas salvas agrupadas por projeto (primeiro nível de pastas). */
export function savedByProject(tree: LibraryNode | undefined): { project: string; files: string[] }[] {
  const out: { project: string; files: string[] }[] = []
  const walk = (node: LibraryNode, acc: string[]): void => {
    for (const child of node.children ?? []) {
      if (child.kind === 'folder') walk(child, acc)
      else if (/\.sql$/i.test(child.name)) acc.push(child.path)
    }
  }
  for (const child of tree?.children ?? []) {
    if (child.kind !== 'folder') continue
    const files: string[] = []
    walk(child, files)
    if (files.length) out.push({ project: child.name, files: files.sort() })
  }
  return out
}
