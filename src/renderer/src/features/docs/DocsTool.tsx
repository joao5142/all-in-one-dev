import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react'
import { Download, FileDown, FileText, FolderOpen, Import, Plus } from 'lucide-react'
import {
  ATTACHMENTS_FOLDER,
  emptyMeta,
  TEMPLATES_FOLDER,
  fileNameFor,
  fillTemplate,
  isoDate,
  linkTarget,
  parseDoc,
  serializeDoc,
  templateBody,
} from '@shared/docs'
import { IMAGE_EXTENSIONS, extOf, joinRel, parentOf, type LibraryEntry } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import type { EditorApi } from '@/components/editor/editor-api'
import { LivePreviewEditor } from '@/components/editor/LivePreviewEditor'
import { Button } from '@/components/ui/Button'
import { useContextMenu } from '@/components/ui/context-menu'
import { PageHeader } from '@/components/ui/PageHeader'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { toast } from '@/lib/toast'
import { findNode, useLibrary } from '@/platform/library/library-store'
import { PathTrail } from '@/platform/library/PathTrail'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { usePathChange } from '@/platform/library/usePathChange'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { useHotkey } from '@/lib/useHotkey'
import { DocBar } from './DocBar'
import { renameDoc, titleOf } from './doc-actions'
import { DocList, type DocItem } from './DocList'
import { DocReader } from './DocReader'
import { BLANK_TEMPLATE, customType, isCustom, templateFor, typeInfo } from './doc-types'
import { htmlForPdf, resolveImage, resolveTarget, sectionId } from './doc-render'
import { isDirty, useDocs } from './docs-store'
import { NewDocDialog, type NewDocInput } from './NewDocDialog'
import { AREA, AUTOSAVE_MS, isDoc, reserved, flatten, foldersOf } from './docs-paths'
import { Welcome } from './DocsChrome'

/** Docs: documentos técnicos com modelo (ADR, RFC, postmortem…), do antigo Tech Lead Docs. */
export function DocsTool() {
  const isActive = useNav((s) => s.tool === 'docs')
  const { active, mode, listOpen, focus, meta, body, saved } = useDocs()
  const tree = useLibrary((s) => s.trees[AREA])
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [newIn, setNewIn] = useState<string | null>(null)
  const [template, setTemplate] = useState<string | null>(null)
  const editor = useRef<EditorApi | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const files = useMemo(() => flatten(tree), [tree])
  const folders = useMemo(() => foldersOf(tree).filter((f) => !reserved(f)), [tree])
  const customTypes = useMemo(
    () =>
      files.filter((f) => parentOf(f) === TEMPLATES_FOLDER && isDoc(f)).map((f) => customType(titleOf(f))),
    [files],
  )
  const dirty = isDirty({ meta, body, saved })

  const docs = useMemo<DocItem[]>(
    () =>
      entries
        .filter((e) => !reserved(e.path))
        .map((e) => {
          // O documento aberto mostra o que está na tela, não o que está em disco.
          const parsed = e.path === active ? { meta, body } : parseDoc(e.text)
          const info = typeInfo(parsed.meta.type)
          return {
            path: e.path,
            title: titleOf(e.path),
            folder: parentOf(e.path),
            mtime: e.mtime,
            meta: parsed.meta,
            haystack:
              `${titleOf(e.path)} ${info.label} ${info.name} ${parsed.meta.status} ${parsed.meta.author} ${parsed.meta.tags.join(' ')} ${parsed.body}`.toLowerCase(),
          }
        }),
    [entries, active, meta, body],
  )

  useEffect(() => {
    void useLibrary.getState().refresh(AREA)
  }, [])
  useEffect(() => {
    let alive = true
    void api.library.scan(AREA, ['md']).then((list) => alive && setEntries(list))
    return () => {
      alive = false
    }
  }, [tree])
  // Reabre o último documento ao voltar ao app.
  useEffect(() => {
    const s = useDocs.getState()
    if (s.active && !s.saved) void s.open(s.active)
  }, [])
  // Salva sozinho enquanto edita.
  useEffect(() => {
    if (!dirty) return
    const id = window.setTimeout(() => void useDocs.getState().flush(), AUTOSAVE_MS)
    return () => window.clearTimeout(id)
  }, [dirty, meta, body])
  // Arquivo alterado por fora (assistente, outro editor): recarrega se não há nada por salvar.
  const mtime = active ? (findNode(tree, active)?.mtime ?? 0) : 0
  useEffect(() => {
    const s = useDocs.getState()
    if (!s.active || !mtime || isDirty(s)) return
    void api.library.read(AREA, s.active).then(
      (text) => {
        const now = useDocs.getState()
        if (now.active !== s.active || isDirty(now) || text === now.saved) return
        useDocs.setState({ ...parseDoc(text), saved: text })
      },
      () => undefined,
    )
  }, [mtime])
  // Modelo do tipo, para a Estrutura.
  useEffect(() => {
    let alive = true
    void templateFor(meta.type).then((t) => alive && setTemplate(t))
    return () => {
      alive = false
    }
  }, [meta.type, customTypes.length])

  useOpenRequest(AREA, (p) => void useDocs.getState().open(p))
  usePathChange(AREA, (from, to) => useDocs.getState().rename(from, to))
  useHotkey('s', () => void useDocs.getState().flush(), isActive)
  useHotkey('b', () => useDocs.getState().toggleList(), isActive)
  useHotkey(
    'e',
    () => useDocs.getState().setMode(useDocs.getState().mode === 'read' ? 'edit' : 'read'),
    isActive,
  )
  useHotkey('f', () => useDocs.getState().setFocus(!useDocs.getState().focus), isActive, true)
  useEffect(() => {
    if (!focus || !isActive) return
    const onKey = (e: KeyboardEvent) => {
      // Esc fecha primeiro o que estiver aberto por cima (busca do editor, caixas).
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]'))
        useDocs.getState().setFocus(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [focus, isActive])

  const create = async (input: NewDocInput) => {
    setNewIn(null)
    const lib = useLibrary.getState()
    const raw = input.type ? await templateFor(input.type) : BLANK_TEMPLATE
    const meta = { ...emptyMeta(), type: input.type, author: input.author, created: isoDate(new Date()) }
    const text = serializeDoc(
      meta,
      fillTemplate(templateBody(raw ?? BLANK_TEMPLATE), input.title, input.author),
    )
    const path = await lib.createFile(AREA, input.folder, `${fileNameFor(input.title)}.md`, text)
    if (!path) return
    if (input.author) useDocs.getState().setAuthor(input.author)
    await useDocs.getState().open(path)
    if (useDocs.getState().mode === 'read') useDocs.getState().setMode('edit')
  }

  /** Insere Markdown no cursor do editor; em Leitura (sem editor), no fim do documento. */
  const insert = (markdown: string) => {
    if (editor.current) editor.current.insert(markdown)
    else useDocs.getState().setBody(`${useDocs.getState().body.replace(/\s*$/, '')}\n\n${markdown.trim()}\n`)
  }

  const goto = (index: number, line: number) => {
    if (editor.current) editor.current.revealLine(line)
    else document.getElementById(sectionId(index))?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  const attachFolder = () => joinRel(parentOf(active ?? ''), ATTACHMENTS_FOLDER)
  const imageMarkdown = (paths: string[]) =>
    paths
      .map(
        (p) =>
          `![${titleOf(p).replace(/\.[a-z0-9]+$/i, '')}](${linkTarget(`${ATTACHMENTS_FOLDER}/${p.split('/').pop()}`)})`,
      )
      .join('\n\n')

  const attachFromDisk = async () => {
    if (!active) return
    try {
      const created = await api.library.importFiles(AREA, attachFolder(), [
        { name: 'Imagens', extensions: [...IMAGE_EXTENSIONS] },
      ])
      if (created.length === 0) return
      await useLibrary.getState().refresh(AREA)
      insert(`\n${imageMarkdown(created)}\n`)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  /** Imagens coladas ou arrastadas: grava em `anexos/` e insere o Markdown. */
  const attachFiles = async (list: File[]) => {
    if (!active) return
    const created: string[] = []
    for (const file of list) {
      const ext = extOf(file.name) || file.type.split('/')[1] || 'png'
      const name = file.name && extOf(file.name) ? file.name : `imagem-${Date.now()}.${ext}`
      try {
        created.push(
          await api.library.saveAsset(AREA, attachFolder(), name, new Uint8Array(await file.arrayBuffer())),
        )
      } catch (err) {
        toast.error(errorMessage(err))
      }
    }
    if (created.length === 0) return
    await useLibrary.getState().refresh(AREA)
    insert(`\n${imageMarkdown(created)}\n`)
  }
  const imagesFrom = (items: FileList | undefined | null): File[] =>
    [...(items ?? [])].filter((f) => f.type.startsWith('image/'))
  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    const images = imagesFrom(e.clipboardData.files)
    if (images.length === 0 || mode === 'read') return
    e.preventDefault()
    e.stopPropagation()
    void attachFiles(images)
  }
  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    const images = imagesFrom(e.dataTransfer.files)
    if (images.length === 0) return
    e.preventDefault()
    e.stopPropagation()
    void attachFiles(images)
  }

  const exportPdf = async () => {
    if (!active) return
    await useDocs.getState().flush()
    const s = useDocs.getState()
    try {
      const saved = await api.docs.exportPdf({
        title: titleOf(active),
        type: s.meta.type,
        // Na capa vai o nome do tipo por extenso, como no Tech Lead Docs (POSTMORTEM, não PM).
        typeLabel: !s.meta.type ? 'DOC' : isCustom(s.meta.type) ? typeInfo(s.meta.type).name : s.meta.type,
        status: s.meta.status,
        author: s.meta.author,
        created: s.meta.created,
        updated: mtime || Date.now(),
        tags: s.meta.tags,
        html: await htmlForPdf(s.body, active, files),
      })
      if (saved) toast.success(`PDF salvo em ${saved}`)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const exportMarkdown = async () => {
    if (!active) return
    const s = useDocs.getState()
    const title = titleOf(active)
    const head =
      `# ${title}\n\n**Tipo:** ${s.meta.type ? typeInfo(s.meta.type).label : 'DOC'} | **Status:** ${s.meta.status} | **Autor:** ${s.meta.author}\n\n` +
      (s.meta.created ? `**Criado em:** ${s.meta.created.split('-').reverse().join('/')}\n\n` : '') +
      '---\n\n'
    const saved = await api.files.saveAs(`${fileNameFor(title)}.md`, head + s.body, [
      { name: 'Markdown', extensions: ['md'] },
    ])
    if (saved) toast.success(`Markdown salvo em ${saved}`)
  }

  const importLegacy = async () => {
    try {
      const r = await api.docs.importLegacy()
      if (!r) return
      await useLibrary.getState().refresh(AREA)
      const parts = [
        `${r.imported} documento(s) importado(s)`,
        r.images ? `${r.images} imagem(ns)` : '',
        r.templates ? `${r.templates} modelo(s)` : '',
        r.skipped ? `${r.skipped} já estavam aqui` : '',
      ].filter(Boolean)
      if (r.failed.length) toast.error(`${parts.join(', ')}. Não consegui ler: ${r.failed.join('; ')}`)
      else if (r.imported + r.skipped === 0) toast.info(`Nenhum documento do Tech Lead Docs em ${r.source}.`)
      else toast.success(`${parts.join(', ')}.`)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const openTemplates = async () => {
    const lib = useLibrary.getState()
    if (!findNode(lib.trees[AREA], TEMPLATES_FOLDER)) {
      await api.library.create(
        AREA,
        TEMPLATES_FOLDER,
        'Exemplo de modelo.md',
        'file',
        '# {{title}}\n\n**Autor:** {{author}}  \n**Data:** {{date}}\n\n## Contexto\n\n> Por que este documento existe?\n\n## Conteúdo\n\n- ...\n\n## Próximos passos\n\n- [ ] ...\n',
      )
      await lib.refresh(AREA)
      toast.info('Cada arquivo .md nesta pasta vira um tipo em "Novo documento".')
    }
    await api.library.reveal(AREA, joinRel(TEMPLATES_FOLDER, 'Exemplo de modelo.md'))
  }

  const openDoc = (p: string) => void useDocs.getState().open(p)
  const editorProps = {
    label: 'Conteúdo do documento',
    value: body,
    onChange: (v: string) => useDocs.getState().setBody(v),
    apiRef: editor,
  }
  const words = useMemo(() => body.split(/\s+/).filter(Boolean).length, [body])

  return (
    <div className={cn('flex h-full flex-col', focus && 'fixed inset-0 z-40 bg-bg')}>
      {!focus && (
        <PageHeader
          title="Docs"
          context={
            active ? (
              <button
                type="button"
                title="Renomear (o título é o nome do arquivo)"
                onClick={() => void renameDoc(active)}
                className="min-w-0 rounded-md px-1.5 py-1 hover:bg-surface-2"
              >
                <PathTrail folder={parentOf(active)} name={titleOf(active)} />
              </button>
            ) : (
              <span className="text-xs text-ink-muted">{docs.length} documentos</span>
            )
          }
          actions={
            <>
              <Button
                variant="outline"
                icon={<Download size={14} />}
                disabled={!active}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect()
                  useContextMenu.getState().show(rect.left, rect.bottom + 4, [
                    {
                      label: 'PDF (com capa)',
                      icon: <FileDown size={14} />,
                      onSelect: () => void exportPdf(),
                    },
                    {
                      label: 'Markdown',
                      icon: <FileText size={14} />,
                      onSelect: () => void exportMarkdown(),
                    },
                  ])
                }}
              >
                Exportar
              </Button>
              <Button
                variant="primary"
                icon={<Plus size={14} />}
                onClick={() => setNewIn(active ? parentOf(active) : '')}
              >
                Novo documento
              </Button>
            </>
          }
          menu={[
            {
              label: 'Importar do Tech Lead Docs…',
              icon: <Import size={14} />,
              onSelect: () => void importLegacy(),
            },
            {
              label: 'Meus modelos (pasta Modelos)',
              icon: <FolderOpen size={14} />,
              onSelect: () => void openTemplates(),
            },
            {
              label: 'Abrir a pasta Docs',
              icon: <FolderOpen size={14} />,
              onSelect: () => void api.library.reveal(AREA, active ? parentOf(active) : ''),
            },
            { label: 'Recarregar', onSelect: () => void useLibrary.getState().refresh(AREA) },
          ]}
        />
      )}
      <div className="flex min-h-0 flex-1">
        {(listOpen || !active) && !focus && (
          <ResizablePane
            as="aside"
            id="docs.tree"
            side="left"
            label="lista de documentos"
            defaultSize={336}
            min={220}
            max={520}
            className="border-r border-line"
          >
            <DocList docs={docs} active={active} onNew={setNewIn} />
          </ResizablePane>
        )}

        {active ? (
          <div className="flex min-w-0 flex-1 flex-col">
            <DocBar
              path={active}
              template={template}
              files={files}
              folders={folders}
              customTypes={customTypes}
              mtime={mtime}
              onGoto={goto}
              onAttach={() => void attachFromDisk()}
            />
            <div
              className="flex min-h-0 flex-1"
              onPasteCapture={onPaste}
              onDropCapture={onDrop}
              onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
            >
              {mode === 'read' && (
                <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto">
                  <DocReader
                    path={active}
                    body={body}
                    files={files}
                    onOpenDoc={openDoc}
                    className="mx-auto max-w-[780px] px-8 py-7"
                  />
                </div>
              )}
              {mode === 'edit' && (
                <LivePreviewEditor
                  key={active}
                  {...editorProps}
                  resolveImage={(t) => resolveImage(t, active, files)}
                  openLink={(t) => {
                    const p = resolveTarget(t, active, files)
                    if (p && isDoc(p)) openDoc(p)
                  }}
                  className="min-w-0 flex-1"
                />
              )}
              {mode === 'source' && (
                <CodeEditor
                  key={active}
                  {...editorProps}
                  language="markdown"
                  wrap
                  className="min-h-0 min-w-0 flex-1"
                />
              )}
              {mode === 'split' && (
                <>
                  <ResizablePane
                    id="docs.split"
                    side="left"
                    label="Markdown"
                    defaultSize={520}
                    min={280}
                    max={1100}
                    className="border-r border-line"
                  >
                    <CodeEditor key={active} {...editorProps} language="markdown" wrap className="h-full" />
                  </ResizablePane>
                  <div className="min-w-0 flex-1 overflow-y-auto">
                    <DocReader
                      path={active}
                      body={body}
                      files={files}
                      onOpenDoc={openDoc}
                      className="px-7 py-6"
                    />
                  </div>
                </>
              )}
            </div>
            <div className="flex flex-none items-center gap-4 border-t border-line px-5 py-1.5 text-xs text-ink-faint">
              <span className="flex items-center gap-1.5">
                <span className={cn('h-1.5 w-1.5 rounded-full', dirty ? 'bg-warn' : 'bg-ok')} />
                {dirty ? 'Salvando…' : 'Salvo'}
              </span>
              <span>{words} palavras</span>
              <span className="flex-1" />
              <span className="truncate">Docs/{active}</span>
            </div>
          </div>
        ) : (
          <Welcome
            hasDocs={docs.length > 0}
            onNew={() => setNewIn('')}
            onImport={() => void importLegacy()}
          />
        )}
      </div>

      {newIn !== null && (
        <NewDocDialog
          folders={folders}
          customTypes={customTypes}
          defaultFolder={newIn}
          defaultAuthor={useDocs.getState().author}
          onCreate={(input) => void create(input)}
          onClose={() => setNewIn(null)}
        />
      )}
    </div>
  )
}
