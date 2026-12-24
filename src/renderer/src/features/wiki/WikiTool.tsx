import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { useLayout, usePaneVisible } from '@/components/ui/layout-store'
import { PaneToggle } from '@/components/ui/PaneToggle'
import { FilePlus2, FileText, FolderOpen, Image as ImageIcon, Pencil, Plus, Search } from 'lucide-react'
import { IMAGE_EXTENSIONS, baseName, parentOf, validateName, type LibraryEntry } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { LivePreviewEditor } from '@/components/editor/LivePreviewEditor'
import type { EditorApi } from '@/components/editor/editor-api'
import { editorMenu, readerMenu } from '@/components/editor/text-menu'
import { Button } from '@/components/ui/Button'
import { openContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { prompt } from '@/components/ui/dialogs'
import { PageHeader } from '@/components/ui/PageHeader'
import {
  imageFolderFor,
  isImageFile,
  pastedLabel,
  readClipboard,
  saveImages,
  useImageDrop,
} from '@/platform/library/images'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { useLibrary } from '@/platform/library/library-store'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { usePathChange } from '@/platform/library/usePathChange'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { useHotkey } from '@/lib/useHotkey'
import { useWiki } from './wiki-store'
import { flatten, search, isNote, titleOf } from './wiki-search'
import { AREA, resolveImage, followLink } from './wiki-links'
import { ModeSwitch, TabBar, Crumbs, Welcome } from './components/Chrome'
import { ImagePreview } from './components/ImagePreview'
import { NoteReader } from './components/NoteReader'
import { SidePanel, SearchResults } from './components/SidePanel'

const AUTOSAVE_MS = 600
const inTree = (name: string): boolean => isNote(name) || isImageFile(name)

/** Wiki: o cofre do Obsidian dentro do app (pastas, abas, links, imagens e Mermaid). */
export function WikiTool() {
  const isActive = useNav((s) => s.tool === 'wiki')
  const { tabs, active, mode, content, saved } = useWiki()
  const tree = useLibrary((s) => s.trees[AREA])
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [query, setQuery] = useState('')
  const [preview, setPreview] = useState<string | null>(null)

  const files = useMemo(() => flatten(tree), [tree])

  useEffect(() => {
    void useLibrary.getState().refresh(AREA)
  }, [])
  // Texto das notas para busca e "Citada em": relê quando a árvore muda.
  useEffect(() => {
    let alive = true
    void api.library.scan(AREA, ['md']).then((list) => alive && setEntries(list))
    return () => {
      alive = false
    }
  }, [tree])
  // Reabre a última nota ao voltar ao app.
  useEffect(() => {
    const s = useWiki.getState()
    if (s.active && !s.content) void s.open(s.active)
  }, [])
  // Salva sozinho enquanto edita.
  useEffect(() => {
    if (content === saved) return
    const id = window.setTimeout(() => void useWiki.getState().flush(), AUTOSAVE_MS)
    return () => window.clearTimeout(id)
  }, [content, saved])

  useOpenRequest(AREA, (p) => void useWiki.getState().open(p))
  usePathChange(AREA, (from, to) => useWiki.getState().rename(from, to))
  useHotkey('s', () => void useWiki.getState().flush(), isActive)
  useHotkey(
    'e',
    () => useWiki.getState().setMode(useWiki.getState().mode === 'read' ? 'edit' : 'read'),
    isActive,
  )
  useHotkey('f', () => document.getElementById('wiki-search')?.focus(), isActive)

  useHotkey('b', () => useLayout.getState().toggleHidden('wiki.tree'), isActive)
  useHotkey('b', () => useLayout.getState().toggleHidden('wiki.side'), isActive, true)
  const showTree = usePaneVisible('wiki.tree')
  const showSide = usePaneVisible('wiki.side')

  const results = useMemo(() => search(entries, query), [entries, query])
  const noteCount = files.filter(isNote).length

  const editor = useRef<EditorApi | null>(null)
  /** No cursor do editor; em Leitura, no fim da nota. */
  const insert = (text: string) => {
    if (editor.current) return editor.current.insert(text)
    const { content: now, setContent } = useWiki.getState()
    setContent(`${now.replace(/\s*$/, '')}\n\n${text.trim()}\n`)
    toast.success('Colado no fim da nota')
  }
  // `![[nome]]`, como o Obsidian escreve: a mesma nota abre igual nos dois.
  const embed = (paths: string[]) => {
    if (paths.length) insert(paths.map((p) => `![[${baseName(p)}]]`).join('\n'))
  }
  const attach = async (images: File[]) => {
    if (active) embed(await saveImages(AREA, imageFolderFor(active, files), images))
  }
  const pickImage = async () => {
    if (!active) return
    try {
      const filters = [{ name: 'Imagens', extensions: [...IMAGE_EXTENSIONS] }]
      const paths = await api.library.importFiles(AREA, imageFolderFor(active, files), filters)
      if (paths.length) await useLibrary.getState().refresh(AREA)
      embed(paths)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  const paste = async () => {
    const { text, images } = await readClipboard()
    if (images.length) await attach(images)
    else if (text) insert(text)
  }
  const dropZone = useImageDrop(isActive && !!active, (images) => void attach(images))

  /** A seleção vira uma nota ao lado, e um link fica no lugar dela. */
  const extract = async (text: string) => {
    if (!active) return
    const first = text
      .trim()
      .split('\n')[0]!
      .replace(/^[#>\-*\s]+/, '')
    const name = await prompt({
      title: 'Extrair para uma nota',
      label: 'Nome da nota nova. No lugar do trecho fica um link para ela.',
      defaultValue: first
        .replace(/[<>:"/\\|?*#^[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60),
      validate: validateName,
    })
    if (!name) return
    const file = isNote(name) ? name : `${name}.md`
    const path = await useLibrary.getState().createFile(AREA, parentOf(active), file, `${text.trim()}\n`)
    if (path) editor.current?.insert(`[[${titleOf(path)}]]`)
  }

  const onContextMenu = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement
    const text = mode === 'read' ? (window.getSelection()?.toString() ?? '') : (editor.current?.selection() ?? '') // prettier-ignore
    const first = text
      .trim()
      .split('\n')[0]!
      .replace(/^#+\s*/, '')
    const find: MenuEntry[] = first
      ? [{ label: `Buscar por "${first}"`, icon: <Search size={14} />, onSelect: () => setQuery(first) }]
      : []
    if (mode === 'read') {
      const edit = () => useWiki.getState().setMode('edit')
      const extra = [...find, { label: 'Editar esta nota', icon: <Pencil size={14} />, hint: 'Ctrl+E', onSelect: edit }] // prettier-ignore
      openContextMenu(e, readerMenu(target, target.closest('article') ?? target, extra))
    } else if (editor.current) {
      const extra = first
        ? [...find, { label: 'Extrair para uma nota…', icon: <FilePlus2 size={14} />, onSelect: () => void extract(text) }] // prettier-ignore
        : []
      openContextMenu(
        e,
        editorMenu({
          editor: editor.current,
          paste: () => void paste(),
          pickImage: () => void pickImage(),
          extra,
        }),
      )
    }
  }

  const newNote = async () => {
    const lib = useLibrary.getState()
    const folder = lib.currentFolder[AREA] || (active ? parentOf(active) : '')
    const name = await prompt({
      title: 'Nova nota na Wiki',
      label: `Nome (em ${folder ? `Wiki/${folder}` : 'Wiki'})`,
      defaultValue: 'Nova nota',
      validate: validateName,
    })
    if (!name) return
    const file = isNote(name) ? name : `${name}.md`
    const path = await lib.createFile(AREA, folder, file, `# ${titleOf(file)}\n\n`)
    if (path) {
      await useWiki.getState().open(path, { newTab: true })
      useWiki.getState().setMode('edit')
    }
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Wiki"
        context={<span className="text-xs text-ink-muted">{noteCount} notas</span>}
        actions={
          <>
            <PaneToggle id="wiki.tree" side="left" label="as pastas" shortcut="Ctrl+B" />
            <PaneToggle id="wiki.side" side="right" label="o índice e as citações" shortcut="Ctrl+Shift+B" />
            <ModeSwitch />
            <Button variant="primary" icon={<Plus size={14} />} onClick={() => void newNote()}>
              Nova nota
            </Button>
          </>
        }
        menu={[
          {
            label: 'Abrir a pasta da Wiki',
            icon: <FolderOpen size={14} />,
            onSelect: () => void api.library.reveal(AREA, active ? parentOf(active) : ''),
          },
          { label: 'Recarregar', onSelect: () => void useLibrary.getState().refresh(AREA) },
        ]}
      />
      <div className="flex min-h-0 flex-1">
        {showTree && (
          <ResizablePane
            as="aside"
            id="wiki.tree"
            side="left"
            label="cofres"
            defaultSize={260}
            min={180}
            max={520}
            className="flex flex-col border-r border-line"
          >
            <label className="relative m-2.5 mb-1 block">
              <span className="sr-only">Buscar na Wiki</span>
              <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-ink-faint" />
              <input
                id="wiki-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
                placeholder={`Buscar em ${noteCount} notas…`}
                className="h-8 w-full rounded-lg border border-line bg-surface-1 pl-8 pr-2.5 outline-hidden focus:border-ink-faint"
              />
            </label>
            {query.trim() ? (
              <SearchResults results={results} query={query} />
            ) : (
              <LibraryTree
                area={AREA}
                title="Cofres"
                rootLabel="Wiki"
                fileFilter={inTree}
                uncounted={isImageFile}
                activeFile={active}
                onOpenFile={(p) => (isImageFile(p) ? setPreview(p) : void useWiki.getState().open(p))}
                newFile={{ label: 'Nova nota', defaultName: 'Nova nota.md', content: '' }}
                importFilters={[{ name: 'Markdown', extensions: ['md'] }]}
                fileRow={(n) => ({ label: pastedLabel(n.name), hint: n.name })}
                fileIcon={(n) => (isImageFile(n) ? <ImageIcon size={14} /> : <FileText size={14} />)}
                className="flex-1"
              />
            )}
          </ResizablePane>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {tabs.length > 0 && <TabBar tabs={tabs} active={active} />}
          {active ? (
            <div className="flex min-h-0 flex-1">
              <div
                className="min-w-0 flex-1 overflow-y-auto"
                id="wiki-scroll"
                onContextMenu={onContextMenu}
                {...dropZone}
              >
                {mode === 'edit' ? (
                  <div className="flex h-full flex-col">
                    <Crumbs path={active} className="mx-auto w-full max-w-[780px] px-8 pt-5" />
                    <LivePreviewEditor
                      key={active}
                      label="Conteúdo da nota"
                      apiRef={editor}
                      value={content}
                      onChange={(v) => useWiki.getState().setContent(v)}
                      resolveImage={(target) =>
                        // A lista lida na hora: a imagem pode ter acabado de ser colada.
                        resolveImage(target, active, flatten(useLibrary.getState().trees[AREA]))
                      }
                      openLink={(target, heading, newTab) =>
                        void followLink(target, heading, active, files, newTab)
                      }
                      className="flex-1"
                    />
                  </div>
                ) : mode === 'source' ? (
                  <div className="flex h-full flex-col">
                    <Crumbs path={active} className="px-8 pt-5" />
                    <CodeEditor
                      label="Conteúdo da nota"
                      apiRef={editor}
                      value={content}
                      onChange={(v) => useWiki.getState().setContent(v)}
                      language="markdown"
                      wrap
                      className="min-h-0 flex-1"
                    />
                  </div>
                ) : (
                  <NoteReader path={active} source={content} files={files} />
                )}
              </div>
              {showSide && (
                <SidePanel path={active} source={content} entries={entries} saved={content === saved} />
              )}
            </div>
          ) : (
            <Welcome hasNotes={noteCount > 0} onNew={() => void newNote()} />
          )}
        </div>
      </div>
      {preview && (
        <ImagePreview
          key={preview}
          path={preview}
          onClose={() => setPreview(null)}
          onInsert={
            active
              ? () => {
                  setPreview(null)
                  embed([preview])
                }
              : undefined
          }
        />
      )}
    </div>
  )
}
