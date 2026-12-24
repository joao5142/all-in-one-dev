import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react'
import {
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  FolderSearch,
  Import,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { baseName, extOf, parentOf, stripExt, validateName, type LibraryArea, type LibraryNode } from '@shared/library' // prettier-ignore
import { IconButton } from '@/components/ui/Button'
import { openContextMenu, useContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { confirm, prompt } from '@/components/ui/dialogs'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { toast } from '@/lib/toast'
import { useLibrary } from './library-store'
import { ancestorsOf, canMove, foldersIn, treeView } from './tree-logic'

/** Tipo MIME usado no arrastar-e-soltar entre árvore e listas. */
export const DRAG_MIME = 'application/x-devsuite-path'

export interface NewFileOption {
  label: string
  defaultName: string
  content?: string
}

/** Como um arquivo aparece na linha dele. */
export interface FileRow {
  /** Texto da linha (sem isto, o nome do arquivo). */
  label?: string
  /** No lugar do ícone. */
  mark?: ReactNode
  /** À direita: data, situação. */
  end?: ReactNode
  hint?: string
}

const ALWAYS = () => true

interface LibraryTreeProps {
  area: LibraryArea
  title: string
  /** Barra própria no lugar do título com os botões. */
  header?: ReactNode
  fileFilter?: (name: string) => boolean
  /** Arquivos que aparecem sem entrar na conta da pasta. */
  uncounted?: (name: string) => boolean
  /** Pastas que não aparecem (ex.: os anexos dos Docs). */
  folderFilter?: (path: string) => boolean
  /** Numa busca: só estes arquivos, com as pastas deles abertas. */
  only?: ReadonlySet<string> | null
  /** Arquivo aberto agora (destacado). */
  activeFile?: string | null
  onOpenFile?: (path: string) => void
  /** Opções do botão "novo arquivo". Sem elas o botão não aparece. */
  newFile?: NewFileOption
  /** Cria o arquivo do jeito da ferramenta, sem perguntar o nome aqui. */
  onNewFile?: (folder: string) => void
  importFilters?: Array<{ name: string; extensions: string[] }>
  fileIcon?: (name: string) => ReactNode
  fileRow?: (node: LibraryNode) => FileRow
  /** Ordem dos arquivos dentro da pasta (sem isto, pelo nome). */
  fileOrder?: (a: LibraryNode, b: LibraryNode) => number
  /** Ações a mais no menu de um arquivo. */
  fileMenu?: (path: string) => MenuEntry[]
  /** Antes de renomear, mover ou excluir: a ferramenta grava ou fecha o que está aberto. */
  beforeChange?: (path: string, change: 'move' | 'trash') => Promise<void> | void
  /** Rótulo da linha da raiz. `null`: sem a linha. */
  rootLabel?: string | null
  /** Quando nada passa na busca, ou a área está vazia. */
  emptyText?: string
  className?: string
}

/**
 * Árvore de pastas reais da biblioteca, compartilhada por todas as ferramentas.
 * A pasta abre no lugar, com o conteúdo dentro; arrastar move; botão direito abre o menu.
 */
export function LibraryTree({
  area,
  title,
  header,
  fileFilter,
  uncounted,
  folderFilter,
  only = null,
  activeFile,
  onOpenFile,
  newFile,
  onNewFile,
  importFilters,
  fileIcon,
  fileRow,
  fileOrder,
  fileMenu,
  beforeChange,
  rootLabel = 'Todas',
  emptyText = 'Vazio. Crie uma pasta ou um arquivo.',
  className,
}: LibraryTreeProps) {
  const tree = useLibrary((s) => s.trees[area])
  const expanded = useLibrary((s) => s.expanded[area])
  const current = useLibrary((s) => s.currentFolder[area])
  const lib = useLibrary.getState
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const show = (node: LibraryNode): boolean =>
    node.kind === 'folder' ? (folderFilter ?? ALWAYS)(node.path) : (fileFilter ?? ALWAYS)(node.name)
  // Os filtros são funções fixas de cada ferramenta: só a árvore e a busca mudam o resultado.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const view = useMemo(() => treeView(tree, show, only, uncounted), [tree, only])
  const canCreate = !!(newFile || onNewFile)
  const newLabel = newFile?.label ?? 'Novo arquivo'

  // Abriu um arquivo (pela lista, pela busca ou pelo Ctrl K): mostra onde ele está.
  useEffect(() => {
    if (!activeFile) return
    for (const folder of ancestorsOf(activeFile)) lib().toggle(area, folder, true)
    const id = requestAnimationFrame(() =>
      box.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }),
    )
    return () => cancelAnimationFrame(id)
  }, [activeFile, area, lib])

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
    if (onNewFile) return onNewFile(parent)
    if (!newFile) return
    const name = await askName(newFile.label, newFile.defaultName)
    if (!name) return
    const path = await lib().createFile(area, parent, name, newFile.content ?? '')
    if (path) onOpenFile?.(path)
  }

  const renameNode = async (node: LibraryNode) => {
    // Se a linha mostra o nome sem a extensão, ela fica de fora aqui também e volta sozinha.
    const stem = stripExt(node.name)
    const short = node.kind === 'file' && fileRow?.(node).label === stem
    const typed = await askName(`Renomear "${short ? stem : node.name}"`, short ? stem : node.name)
    if (!typed) return
    const ext = `.${extOf(node.name)}`
    const name = short && !typed.toLowerCase().endsWith(ext.toLowerCase()) ? typed + ext : typed
    if (name === node.name) return
    await beforeChange?.(node.path, 'move')
    await lib().rename(area, node.path, name)
  }

  /** Move e oferece Desfazer. */
  const moveTo = async (path: string, target: string) => {
    if (!canMove(path, target)) return
    const from = parentOf(path)
    await beforeChange?.(path, 'move')
    const next = await lib().move(area, path, target)
    if (!next) return
    const where = target ? baseName(target) : 'fora das pastas'
    toast.action(`${stripExt(baseName(path))} foi para ${where}`, 'Desfazer', () => {
      void (async () => {
        await beforeChange?.(next, 'move')
        await lib().move(area, next, from)
      })()
    })
  }

  /** Mover sem arrastar: abre a lista de pastas no lugar do menu. */
  const chooseTarget = (path: string) => {
    const { x, y } = useContextMenu.getState()
    const targets = ['', ...foldersIn(tree, show)].filter((f) => canMove(path, f))
    useContextMenu.getState().show(
      x,
      y,
      targets.map((f) => ({
        label: f ? f.split('/').join(' / ') : 'Fora das pastas',
        icon: <Folder size={14} />,
        onSelect: () => void moveTo(path, f),
      })),
    )
  }

  const trashNode = async (node: LibraryNode) => {
    const ok = await confirm({
      title: `Excluir "${(node.kind === 'file' && fileRow?.(node).label) || node.name}"?`,
      message:
        node.kind === 'folder'
          ? 'A pasta e tudo dentro dela vão para a lixeira do sistema.'
          : 'O arquivo vai para a lixeira do sistema.',
      confirmLabel: 'Excluir',
      danger: true,
    })
    if (!ok) return
    await beforeChange?.(node.path, 'trash')
    await lib().trash(area, node.path)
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
    if (canCreate)
      entries.push({
        label: newLabel,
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
      if (!isFolder && fileMenu) entries.push(...fileMenu(node.path))
      entries.push({ label: 'Renomear', icon: <Pencil size={14} />, onSelect: () => renameNode(node) })
      if (['', ...foldersIn(tree, show)].some((f) => canMove(node.path, f)))
        entries.push({
          label: 'Mover para…',
          icon: <FolderInput size={14} />,
          onSelect: () => chooseTarget(node.path),
        })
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
    await moveTo(path, folder)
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

  const sortFiles = (list: LibraryNode[]): LibraryNode[] =>
    fileOrder
      ? [...list.filter((n) => n.kind === 'folder'), ...list.filter((n) => n.kind === 'file').sort(fileOrder)]
      : list
  const childrenOf = (node: LibraryNode): LibraryNode[] =>
    sortFiles(
      (node.children ?? []).filter((c) =>
        c.kind === 'folder' ? view.counts.has(c.path) && show(c) : view.files.has(c.path),
      ),
    )

  const dragProps = (path: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.stopPropagation()
      e.dataTransfer.setData(DRAG_MIME, JSON.stringify({ area, path }))
      e.dataTransfer.effectAllowed = 'move'
    },
  })
  const menuProps = (node: LibraryNode) => ({
    onContextMenu: (e: React.MouseEvent) => {
      e.stopPropagation()
      openContextMenu(e, menuFor(node))
    },
  })

  const renderFile = (node: LibraryNode): ReactNode => {
    const row = fileRow?.(node) ?? {}
    const active = activeFile === node.path
    return (
      <li key={node.path} role="treeitem" aria-selected={active}>
        <button
          type="button"
          aria-current={active ? 'true' : undefined}
          title={row.hint}
          {...dragProps(node.path)}
          {...menuProps(node)}
          onClick={() => {
            lib().setCurrentFolder(area, parentOf(node.path))
            onOpenFile?.(node.path)
          }}
          className={cn(
            'flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] text-ink',
            active ? 'bg-hue/12 font-semibold' : 'hover:bg-surface-2/60',
          )}
        >
          {row.mark ?? (
            <span className={cn('flex-none', active ? 'text-hue' : 'text-ink-faint')}>
              {fileIcon?.(node.name) ?? <FileText size={15} />}
            </span>
          )}
          <span className="min-w-0 flex-1 truncate">{row.label ?? node.name}</span>
          {row.end && <span className="flex-none text-xs font-normal text-ink-muted">{row.end}</span>}
        </button>
      </li>
    )
  }

  const renderFolder = (node: LibraryNode): ReactNode => {
    const isOpen = !!only || expanded.includes(node.path)
    const inside = childrenOf(node)
    const count = view.counts.get(node.path) ?? 0
    // Escolhida para receber o próximo arquivo, sem ser a pasta do que está aberto.
    const chosen = current === node.path && (!activeFile || parentOf(activeFile) !== node.path)
    return (
      <li
        key={node.path}
        role="treeitem"
        aria-expanded={isOpen}
        aria-selected={chosen}
        {...dropProps(node.path)}
      >
        <div
          {...dragProps(node.path)}
          {...menuProps(node)}
          className={cn(
            'group relative flex h-8 items-center rounded-lg text-[13px]',
            chosen ? 'bg-surface-2' : 'hover:bg-surface-2/60',
            dropTarget === node.path && 'outline-2 -outline-offset-2 outline-hue',
          )}
        >
          <button
            type="button"
            aria-expanded={isOpen}
            className="flex h-full min-w-0 flex-1 items-center gap-1.5 pl-1 pr-2 text-left"
            onClick={() => {
              lib().setCurrentFolder(area, node.path)
              if (!only) lib().toggle(area, node.path)
            }}
          >
            <ChevronRight
              size={13}
              className={cn('flex-none text-ink-muted transition-transform', isOpen && 'rotate-90')}
            />
            {isOpen ? (
              <FolderOpen size={17} className="flex-none fill-hue/20 text-hue" />
            ) : (
              <Folder size={17} className="flex-none fill-hue/20 text-hue" />
            )}
            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{node.name}</span>
            {count > 0 && (
              <span className={cn('flex-none text-xs text-ink-muted', canCreate && 'group-hover:invisible')}>
                {count}
              </span>
            )}
          </button>
          {canCreate && (
            <button
              type="button"
              aria-label={`${newLabel} em ${node.name}`}
              title={`${newLabel} aqui`}
              onClick={() => void createFile(node.path)}
              className="absolute right-1 flex h-6 w-6 items-center justify-center rounded-md text-ink-muted opacity-0 hover:bg-surface-3 hover:text-ink focus-visible:opacity-100 group-hover:opacity-100"
            >
              <Plus size={14} />
            </button>
          )}
        </div>
        {isOpen && (
          // O fio liga a pasta ao que está dentro dela.
          <ul role="group" className="ml-[10px] border-l border-line pl-[9px]">
            {inside.map((c) => (c.kind === 'folder' ? renderFolder(c) : renderFile(c)))}
            {inside.length === 0 && (
              <li className="px-2 py-1.5 text-xs text-ink-muted">
                {node.children?.length
                  ? 'Só arquivos que esta tela não abre.'
                  : 'Pasta vazia. Arraste algo para cá.'}
              </li>
            )}
          </ul>
        )}
      </li>
    )
  }

  const top = tree ? childrenOf(tree) : []
  return (
    <section className={cn('flex min-h-0 flex-col', className)} aria-label={title}>
      {header ?? (
        <header className="flex items-center gap-1 px-3 pb-1 pt-3">
          <h2 className="flex-1 text-xs font-semibold text-ink-muted">{title}</h2>
          {canCreate && (
            <IconButton label={newLabel} onClick={() => void createFile(current)}>
              <FilePlus2 size={15} />
            </IconButton>
          )}
          <IconButton label="Nova pasta" onClick={() => void newFolder(current)}>
            <FolderPlus size={15} />
          </IconButton>
          <IconButton label="Atualizar" onClick={() => void lib().refresh(area)}>
            <RefreshCw size={14} />
          </IconButton>
        </header>
      )}
      <div
        ref={box}
        className={cn(
          'min-h-0 flex-1 overflow-y-auto px-2 pb-8',
          dropTarget === '' && 'rounded-lg outline-2 -outline-offset-2 outline-hue',
        )}
        {...dropProps('')}
        onContextMenu={(e) => tree && openContextMenu(e, menuFor(tree))}
        onClick={(e) => e.target === e.currentTarget && lib().setCurrentFolder(area, '')}
      >
        {rootLabel !== null && (
          <button
            type="button"
            onClick={() => lib().setCurrentFolder(area, '')}
            className={cn(
              'mb-0.5 flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-[13px]',
              current === '' ? 'bg-surface-2 text-ink' : 'text-ink-muted hover:bg-surface-2/60',
            )}
          >
            <Folder size={14} className={current === '' ? 'text-hue' : 'text-ink-faint'} />
            {rootLabel}
          </button>
        )}
        {tree ? (
          <ul role="tree" aria-label={title} className="flex flex-col gap-px">
            {top.map((c) => (c.kind === 'folder' ? renderFolder(c) : renderFile(c)))}
          </ul>
        ) : (
          <p className="px-2 py-1 text-xs text-ink-muted">Carregando…</p>
        )}
        {tree && top.length === 0 && <p className="px-2 py-2 text-xs text-ink-muted">{emptyText}</p>}
      </div>
    </section>
  )
}
