import { useEffect, useMemo, type MouseEvent } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { Copy, CopyPlus, Download, FolderSearch, Plus, Send, Trash2 } from 'lucide-react'
import { baseName, extOf, parentOf, stripExt, validateName, type LibraryEntry } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { openContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { PageHeader } from '@/components/ui/PageHeader'
import { confirm, prompt } from '@/components/ui/dialogs'
import { EmptyState } from '@/components/ui/EmptyState'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { matches } from '@/lib/search'
import { useHotkey } from '@/lib/useHotkey'
import { Tag } from '@/components/ui/Tag'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { PathTrail } from '@/platform/library/PathTrail'
import { TreeToolbar } from '@/platform/library/TreeToolbar'
import { findNode, useLibrary } from '@/platform/library/library-store'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { remapPath, usePathChange } from '@/platform/library/usePathChange'
import { useTransfer } from '@/platform/library/useTransfer'
import { NoteEditor } from './components/NoteEditor'
import { RecentNotes } from './components/RecentNotes'
import { NOTE_EXTENSIONS, collectTags, filterNotes, noteDate, noteLabel } from './notes-logic'
import { useNotes } from './notes-store'

const AREA = 'notas'
const AUTOSAVE_MS = 600
const isNote = (name: string): boolean => NOTE_EXTENSIONS.includes(extOf(name))

/** A pasta das imagens coladas não aparece, a não ser que guarde notas também. */
const hasNotes = (path: string): boolean =>
  !!findNode(useLibrary.getState().trees[AREA], path)?.children?.some(
    (c) => c.kind === 'folder' || isNote(c.name),
  )

export function NotesTool() {
  const active = useNav((s) => s.tool) === 'notes'
  const tree = useLibrary((s) => s.trees.notas)
  const folder = useLibrary((s) => s.currentFolder.notas)
  const { entries, openPath, content, saved, query, tag, list } = useNotes()
  const notes = useNotes.getState()

  // Relê a lista sempre que a árvore muda (criou, moveu, apagou, mexeu pelo Explorer).
  useEffect(() => {
    void useNotes.getState().scan()
  }, [tree])

  // Salvamento automático.
  useEffect(() => {
    if (!openPath || content === saved) return
    const id = window.setTimeout(() => void useNotes.getState().flush(), AUTOSAVE_MS)
    return () => window.clearTimeout(id)
  }, [openPath, content, saved])

  // Salva ao sair da ferramenta ou fechar a janela.
  useEffect(() => {
    if (!active) void useNotes.getState().flush()
  }, [active])
  useEffect(() => {
    const onUnload = () => void useNotes.getState().flush()
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])

  const visible = useMemo(() => filterNotes(entries, query, tag, matches), [entries, query, tag])
  const found = useMemo(
    () => (query.trim() || tag ? new Set(visible.map((n) => n.path)) : null),
    [visible, query, tag],
  )
  const tags = useMemo(() => collectTags(entries), [entries])

  const open = async (path: string) => {
    await notes.open(path)
    useNav.getState().touchRecent(AREA, path)
  }

  useOpenRequest(AREA, (p) => void open(p))
  usePathChange(AREA, (from, to) => {
    const next = remapPath(useNotes.getState().openPath, from, to)
    if (next !== useNotes.getState().openPath) notes.setOpenPath(next)
  })
  useTransfer('notes', async (t) => {
    const name = `${t.name || 'Nota enviada'}.md`
    const path = await useLibrary.getState().createFile(AREA, folder, name, t.content)
    if (path) await open(path)
  })
  useHotkey('f', () => document.getElementById('notes-search')?.focus(), active)
  useHotkey('n', () => void create('md'), active)
  useHotkey('s', () => void useNotes.getState().flush(), active)

  const create = async (kind: 'md' | 'txt' | 'code', into = folder) => {
    let name = kind === 'txt' ? 'Nova nota.txt' : 'Nova nota.md'
    let initial = kind === 'md' ? '# Nova nota\n\n' : ''
    if (kind === 'code') {
      const typed = await prompt({
        title: 'Nova nota de código',
        label: 'Nome com extensão (ex.: consulta.sql)',
        defaultValue: 'trecho.sql',
        validate: validateName,
      })
      if (!typed) return
      name = typed
      initial = ''
    }
    const path = await useLibrary.getState().createFile(AREA, into, name, initial)
    if (path) await open(path)
  }

  const rename = async (path: string, stem: string) => {
    const problem = validateName(stem)
    if (problem) return
    const ext = extOf(path)
    await notes.flush()
    await useLibrary.getState().rename(AREA, path, ext ? `${stem}.${ext}` : stem)
  }

  const trash = async (path: string) => {
    const ok = await confirm({
      title: `Excluir "${baseName(path)}"?`,
      message: 'A nota vai para a lixeira do sistema.',
      confirmLabel: 'Excluir',
      danger: true,
    })
    if (!ok) return
    if (path === useNotes.getState().openPath) notes.close()
    await useLibrary.getState().trash(AREA, path)
  }

  const duplicate = async (path: string) => {
    await notes.flush()
    const text = await api.library.read(AREA, path)
    const copy = await useLibrary.getState().createFile(AREA, parentOf(path), baseName(path), text)
    if (copy) await open(copy)
  }

  /** A árvore vai mexer num arquivo ou pasta: grava o que está aberto, e fecha se for para a lixeira. */
  const beforeChange = async (path: string, change: 'move' | 'trash') => {
    await notes.flush()
    const now = useNotes.getState().openPath
    if (change === 'trash' && now && (now === path || now.startsWith(path + '/'))) notes.close()
  }

  const noteMenu = (e: MouseEvent, note: LibraryEntry) =>
    openContextMenu(e, [
      { label: 'Abrir', onSelect: () => void open(note.path) },
      { label: 'Duplicar', icon: <CopyPlus size={14} />, onSelect: () => void duplicate(note.path) },
      {
        label: 'Mostrar no explorador',
        icon: <FolderSearch size={14} />,
        onSelect: () => void api.library.reveal(AREA, note.path),
      },
      'separator',
      { label: 'Excluir', icon: <Trash2 size={14} />, danger: true, onSelect: () => void trash(note.path) },
    ])

  const preview = useNotes((s) => s.preview)
  const isMarkdown = !!openPath && /\.md$/i.test(openPath)
  const noteName = openPath ? stripExt(baseName(openPath)) : null

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Notas"
        context={
          noteName && (
            <span className="flex min-w-0 items-center gap-2">
              <PathTrail folder={parentOf(openPath!)} name={noteName} />
              {content !== saved && <span className="flex-none text-xs text-ink-muted">salvando…</span>}
            </span>
          )
        }
        actions={
          <>
            {isMarkdown && (
              <Button onClick={() => notes.setPreview(preview === 'preview' ? 'edit' : 'preview')}>
                {preview === 'preview' ? 'Editar' : 'Prévia'}
              </Button>
            )}
            <Button variant="primary" icon={<Plus size={14} />} onClick={() => void create('md')}>
              Nova nota
            </Button>
          </>
        }
        menu={[
          { label: 'Nova nota de texto (.txt)', onSelect: () => void create('txt') },
          { label: 'Nova nota de código…', onSelect: () => void create('code') },
          ...(isMarkdown
            ? [
                {
                  label: preview === 'split' ? 'Só o editor' : 'Editor e prévia lado a lado',
                  onSelect: () => notes.setPreview(preview === 'split' ? 'edit' : 'split'),
                },
              ]
            : []),
          ...(openPath
            ? ([
                'separator',
                {
                  label: 'Copiar conteúdo',
                  icon: <Copy size={14} />,
                  onSelect: () => void copyText(content),
                },
                { label: 'Duplicar', icon: <CopyPlus size={14} />, onSelect: () => void duplicate(openPath) },
                {
                  label: 'Exportar para o computador',
                  icon: <Download size={14} />,
                  onSelect: () => void api.files.saveAs(baseName(openPath), content),
                },
                {
                  label: 'Mostrar no explorador',
                  icon: <FolderSearch size={14} />,
                  onSelect: () => void api.library.reveal(AREA, openPath),
                },
                {
                  label: 'Enviar para Código',
                  icon: <Send size={14} />,
                  onSelect: () => useNav.getState().send({ to: 'code', content }),
                },
                ...(/\.(sql|dbml)$/i.test(openPath)
                  ? [
                      {
                        label: 'Enviar para Diagramas',
                        icon: <Send size={14} />,
                        onSelect: () =>
                          useNav.getState().send({
                            to: 'diagrams',
                            content,
                            format: openPath.endsWith('.dbml') ? 'dbml' : 'sql',
                          }),
                      },
                    ]
                  : []),
                'separator',
                {
                  label: 'Excluir nota',
                  icon: <Trash2 size={14} />,
                  danger: true,
                  onSelect: () => void trash(openPath),
                },
              ] as MenuEntry[])
            : []),
        ]}
      />
      <div className="flex min-h-0 flex-1">
        <ResizablePane
          as="aside"
          id="notes.tree"
          side="left"
          label="pastas"
          defaultSize={336}
          min={220}
          max={520}
          className="flex h-full flex-col border-r border-line"
        >
          <TreeToolbar
            area={AREA}
            id="notes-search"
            label="Buscar nas notas"
            query={query}
            onQuery={notes.setQuery}
          >
            <div role="group" aria-label="Ver" className="flex gap-0.5 rounded-lg bg-surface-2 p-0.5">
              {(['folders', 'recent'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={list === id}
                  onClick={() => notes.setList(id)}
                  className={cn(
                    'h-7 flex-1 rounded-md text-xs font-medium',
                    list === id ? 'bg-surface-1 text-ink shadow-xs' : 'text-ink-muted hover:text-ink',
                  )}
                >
                  {id === 'folders' ? 'Pastas' : 'Recentes'}
                </button>
              ))}
            </div>
          </TreeToolbar>
          {list === 'folders' ? (
            <LibraryTree
              area={AREA}
              title="Pastas"
              header={<></>}
              rootLabel={null}
              fileFilter={isNote}
              folderFilter={(p) => baseName(p) !== 'anexos' || hasNotes(p)}
              only={found}
              activeFile={openPath}
              onOpenFile={(p) => void open(p)}
              onNewFile={(into) => void create('md', into)}
              newFile={{ label: 'Nova nota', defaultName: 'Nova nota.md' }}
              fileRow={(n) => ({ label: noteLabel(n.name), end: noteDate(n.mtime) })}
              fileMenu={(path) => [
                {
                  label: 'Duplicar',
                  icon: <CopyPlus size={14} />,
                  onSelect: () => void duplicate(path),
                },
              ]}
              beforeChange={beforeChange}
              importFilters={[{ name: 'Notas', extensions: ['md', 'txt'] }]}
              emptyText={found ? 'Nenhuma nota encontrada.' : 'Nenhuma nota ainda. Crie a primeira.'}
              className="min-h-0 flex-1"
            />
          ) : (
            <RecentNotes
              notes={visible}
              activePath={openPath}
              onOpen={(p) => void open(p)}
              onContextMenu={noteMenu}
            />
          )}
          {tags.length > 0 && (
            <section className="max-h-[30%] flex-none overflow-y-auto border-t border-line px-4 py-3">
              <h2 className="mb-2 text-xs font-semibold text-ink-faint">Tags</h2>
              <div className="flex flex-wrap gap-1.5">
                {tags.map(([t, n]) => (
                  <Tag
                    key={t}
                    name={t}
                    size="sm"
                    active={tag === t}
                    onClick={() => notes.setTag(tag === t ? null : t)}
                    className={cn(tag !== null && tag !== t && 'opacity-50')}
                  >
                    #{t}&nbsp;<span className="opacity-60">{n}</span>
                  </Tag>
                ))}
              </div>
            </section>
          )}
        </ResizablePane>

        {openPath ? (
          <NoteEditor path={openPath} onRename={(stem) => void rename(openPath, stem)} />
        ) : (
          <div className="min-w-0 flex-1">
            <EmptyState title="Nenhuma nota aberta">
              <p>Escolha uma nota na lista ou crie uma nova (Ctrl+N).</p>
              <p className="text-xs">
                As notas são arquivos .md de verdade dentro da pasta Notas da biblioteca.
              </p>
            </EmptyState>
          </div>
        )}
      </div>
    </div>
  )
}
