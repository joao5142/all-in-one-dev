import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import {
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Import,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { parentOf, validateName, type LibraryArea, type LibraryNode } from '@shared/library'
import { IconButton } from '@/components/ui/Button'
import { openContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { confirm, prompt } from '@/components/ui/dialogs'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useLibrary } from './library-store'

/** Tipo MIME usado no arrastar-e-soltar entre árvore e listas. */
export const DRAG_MIME = 'application/x-devsuite-path'

export interface NewFileOption {
  label: string
  defaultName: string
  content?: string
}

interface LibraryTreeProps {
  area: LibraryArea
  title: string
  /** Mostrar arquivos (Código, Diagramas) ou só pastas (Notas, que lista arquivos ao lado). */
  showFiles?: boolean
  fileFilter?: (name: string) => boolean
  /** Arquivo aberto agora (destacado). */
  activeFile?: string | null
  onOpenFile?: (path: string) => void
  /** Opções do botão "novo arquivo". Sem elas o botão não aparece. */
  newFile?: NewFileOption
  importFilters?: Array<{ name: string; extensions: string[] }>
  fileIcon?: (name: string) => ReactNode
  /** Rótulo da pasta raiz da área. */
  rootLabel?: string
  className?: string
}

/**
 * Árvore de pastas reais da biblioteca, compartilhada por todas as ferramentas.
 * Clique seleciona a pasta, arrastar move, botão direito abre o menu.
 */
export function LibraryTree({
  area,
  title,
  showFiles = true,
  fileFilter,
  activeFile,
  onOpenFile,
  newFile,
  importFilters,
  fileIcon,
  rootLabel = 'Todas',
  className,
}: LibraryTreeProps) {
  const tree = useLibrary((s) => s.trees[area])
  const expanded = useLibrary((s) => s.expanded[area])
  const current = useLibrary((s) => s.currentFolder[area])
  const lib = useLibrary.getState
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  useEffect(() => {
    if (!tree) void lib().refresh(area)
  }, [area, tree, lib])

  const askName = (title: string, defaultValue = '') =>
    prompt({ title, label: 'Nome', defaultValue, confirmLabel: 'Salvar', validate: validateName })

  const newFolder = async (parent: string) => {
    const name = await askName(parent ? `Nova subpasta em "${parent}"` : 'Nova pasta', 'Nova pasta')
    if (name) await lib().createFolder(area, parent, name)
  }

  const createFile = async (parent: string) => {
    if (!newFile) return
    const name = await askName(newFile.label, newFile.defaultName)
    if (!name) return
    const path = await lib().createFile(area, parent, name, newFile.content ?? '')
    if (path) onOpenFile?.(path)
  }

  const renameNode = async (node: LibraryNode) => {
    const name = await askName(`Renomear "${node.name}"`, node.name)
    if (name && name !== node.name) await lib().rename(area, node.path, name)
  }

  const trashNode = async (node: LibraryNode) => {
    const ok = await confirm({
      title: `Excluir "${node.name}"?`,
      message:
        node.kind === 'folder'
          ? 'A pasta e tudo dentro dela vão para a lixeira do sistema.'
          : 'O arquivo vai para a lixeira do sistema.',
      confirmLabel: 'Excluir',
      danger: true,
    })
    if (ok) await lib().trash(area, node.path)
  }

  const importInto = async (folder: string) => {
    const created = await api.library.importFiles(area, folder, importFilters)
    if (created.length) {
      await lib().refresh(area)
      lib().toggle(area, folder, true)
    }
  }

  const menuFor = (node: LibraryNode): MenuEntry[] => {
    const isFolder = node.kind === 'folder'
    const folder = isFolder ? node.path : parentOf(node.path)
    const entries: MenuEntry[] = []
    if (!isFolder && onOpenFile)
      entries.push({ label: 'Abrir', icon: <FileText size={14} />, onSelect: () => onOpenFile(node.path) })
    if (newFile)
      entries.push({
        label: newFile.label,
        icon: <FilePlus2 size={14} />,
        onSelect: () => createFile(folder),
      })
    entries.push({
      label: 'Nova subpasta',
      icon: <FolderPlus size={14} />,
      onSelect: () => newFolder(folder),
    })
    entries.push({
      label: 'Importar arquivos aqui',
      icon: <Import size={14} />,
      onSelect: () => importInto(folder),
    })
    if (node.path) {
      entries.push('separator')
      entries.push({ label: 'Renomear', icon: <Pencil size={14} />, onSelect: () => renameNode(node) })
    }
    entries.push({
      label: 'Mostrar no explorador',
      icon: <FolderSearch size={14} />,
      onSelect: () => void api.library.reveal(area, node.path),
    })
    if (node.path) {
      entries.push('separator')
      entries.push({
        label: 'Excluir',
        icon: <Trash2 size={14} />,
        danger: true,
        onSelect: () => trashNode(node),
      })
    }
    return entries
  }

  const onDrop = async (e: DragEvent, folder: string) => {
    e.preventDefault()
    e.stopPropagation()
    setDropTarget(null)
    const raw = e.dataTransfer.getData(DRAG_MIME)
    if (!raw) return
    const { area: fromArea, path } = JSON.parse(raw) as { area: LibraryArea; path: string }
    if (fromArea !== area || !path) return
    await lib().move(area, path, folder)
  }

  const dropProps = (folder: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_MIME)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      setDropTarget(folder)
    },
    onDragLeave: () => setDropTarget((t) => (t === folder ? null : t)),
    onDrop: (e: DragEvent) => void onDrop(e, folder),
  })

  const renderNode = (node: LibraryNode, depth: number): ReactNode => {
    if (node.kind === 'file' && (!showFiles || (fileFilter && !fileFilter(node.name)))) return null
    const isFolder = node.kind === 'folder'
    const isOpen = expanded.includes(node.path)
    const isSelected = isFolder ? current === node.path : activeFile === node.path
    const childFolders = node.children?.filter((c) => c.kind === 'folder' || showFiles) ?? []

    return (
      <li
        key={node.path}
        role="treeitem"
        aria-expanded={isFolder ? isOpen : undefined}
        aria-selected={isSelected}
      >
        <div
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ area, path: node.path }))
            e.dataTransfer.effectAllowed = 'move'
          }}
          {...(isFolder ? dropProps(node.path) : {})}
          onContextMenu={(e) => {
            e.stopPropagation()
            openContextMenu(e, menuFor(node))
          }}
          className={cn(
            'group flex h-7 cursor-pointer items-center gap-1 rounded-md pr-1 text-[13px]',
            isSelected
              ? 'bg-hue/10 font-medium text-ink'
              : 'text-ink-muted hover:bg-surface-2/60 hover:text-ink',
            dropTarget === node.path && 'ring-1 ring-(--tool)',
          )}
          style={{ paddingLeft: 4 + depth * 14 }}
        >
          {isFolder ? (
            <button
              type="button"
              aria-label={isOpen ? 'Recolher' : 'Expandir'}
              onClick={() => lib().toggle(area, node.path)}
              className={cn(
                'flex h-5 w-4 items-center justify-center',
                childFolders.length === 0 && 'invisible',
              )}
            >
              <ChevronRight size={13} className={cn('transition-transform', isOpen && 'rotate-90')} />
            </button>
          ) : (
            <span className="w-4" />
          )}
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            onClick={() => {
              if (isFolder) {
                // Clicar no nome da pasta seleciona e abre ou fecha só ela (como a seta).
                lib().setCurrentFolder(area, node.path)
                if (childFolders.length > 0) lib().toggle(area, node.path)
              } else {
                lib().setCurrentFolder(area, parentOf(node.path))
                onOpenFile?.(node.path)
              }
            }}
          >
            <span className={cn('flex-none', isSelected ? 'text-hue' : 'text-ink-faint')}>
              {isFolder ? (
                isOpen ? (
                  <FolderOpen size={14} />
                ) : (
                  <Folder size={14} />
                )
              ) : (
                (fileIcon?.(node.name) ?? <FileText size={14} />)
              )}
            </span>
            <span className="truncate">{node.name}</span>
          </button>
        </div>
        {isFolder && isOpen && childFolders.length > 0 && (
          <ul role="group">{childFolders.map((c) => renderNode(c, depth + 1))}</ul>
        )}
      </li>
    )
  }

  return (
    <section className={cn('flex min-h-0 flex-col', className)} aria-label={title}>
      <header className="flex items-center gap-1 px-3 pb-1 pt-3">
        <h2 className="flex-1 text-xs font-semibold text-ink-faint">{title}</h2>
        {newFile && (
          <IconButton label={newFile.label} onClick={() => createFile(current)}>
            <FilePlus2 size={15} />
          </IconButton>
        )}
        <IconButton label="Nova pasta" onClick={() => newFolder(current)}>
          <FolderPlus size={15} />
        </IconButton>
        <IconButton label="Atualizar" onClick={() => void lib().refresh(area)}>
          <RefreshCw size={14} />
        </IconButton>
      </header>
      <div
        className={cn('min-h-0 flex-1 overflow-y-auto px-2 pb-3', dropTarget === '' && 'bg-surface-2/40')}
        {...dropProps('')}
        onContextMenu={(e) => tree && openContextMenu(e, menuFor(tree))}
      >
        <button
          type="button"
          onClick={() => lib().setCurrentFolder(area, '')}
          className={cn(
            'mb-0.5 flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-[13px]',
            current === '' ? 'bg-surface-2 text-ink' : 'text-ink-muted hover:bg-surface-2/60',
          )}
        >
          <Folder size={14} className={current === '' ? 'text-(--tool)' : 'text-ink-faint'} />
          {rootLabel}
        </button>
        {tree ? (
          <ul role="tree" aria-label={title}>
            {tree.children?.map((c) => renderNode(c, 0))}
          </ul>
        ) : (
          <p className="px-2 py-1 text-xs text-ink-faint">Carregando…</p>
        )}
        {tree && (tree.children?.length ?? 0) === 0 && (
          <p className="px-2 py-2 text-xs text-ink-faint">Vazio. Crie uma pasta ou um arquivo.</p>
        )}
      </div>
    </section>
  )
}
