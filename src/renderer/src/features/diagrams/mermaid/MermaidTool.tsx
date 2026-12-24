import { useEffect, useRef, useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { Download, Plus, Workflow } from 'lucide-react'
import { toPng } from 'html-to-image'
import { baseName, validateName } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { MermaidView } from '@/components/MermaidView'
import { PanZoom, type PanZoomHandle } from '@/components/PanZoom'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { Button } from '@/components/ui/Button'
import { useContextMenu } from '@/components/ui/context-menu'
import { prompt } from '@/components/ui/dialogs'
import { PageHeader } from '@/components/ui/PageHeader'
import { Status } from '@/components/ui/Status'
import { toast } from '@/lib/toast'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { useLibrary } from '@/platform/library/library-store'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { MERMAID_KIND, renderMermaid, type MermaidResult } from '@/lib/mermaid'
import { useHotkey } from '@/lib/useHotkey'
import { DiagramModeTabs } from './DiagramModeTabs'
import { isMermaidFile, useMermaid } from './mermaid-store'
import { MERMAID_TEMPLATES, type MermaidTemplate } from './templates'

const AREA = 'diagramas'
const FOLDER = 'Mermaid'
const AUTOSAVE_MS = 600

/** Aba Mermaid de Diagramas: código à esquerda, desenho ao vivo à direita. */
export function MermaidTool({ active }: { active: boolean }) {
  const { path, content, saved } = useMermaid()
  const [result, setResult] = useState<MermaidResult | null>(null)
  const panZoom = useRef<PanZoomHandle>(null)
  const previewRef = useRef<HTMLDivElement>(null)

  // Salva sozinho, como as notas.
  useEffect(() => {
    if (content === saved) return
    const id = window.setTimeout(() => void useMermaid.getState().flush(), AUTOSAVE_MS)
    return () => window.clearTimeout(id)
  }, [content, saved])
  useEffect(() => {
    void useLibrary.getState().refresh(AREA)
  }, [])
  // Abre o último diagrama de novo ao voltar ao app.
  useEffect(() => {
    const { path: last, content: loaded } = useMermaid.getState()
    if (last && !loaded) void useMermaid.getState().open(last)
  }, [])

  useHotkey('s', () => void useMermaid.getState().flush(), active)

  const fileName = path ? baseName(path).replace(/\.(mmd|mermaid)$/i, '') : null
  const status = !path ? null : content === saved ? 'salvo' : 'salvando…'

  const exportMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    useContextMenu.getState().show(Math.max(8, rect.right - 240), rect.bottom + 4, [
      { label: 'Copiar imagem', onSelect: () => void copyImage(previewRef.current) },
      { label: 'Salvar como PNG', onSelect: () => void savePng(previewRef.current, fileName ?? 'diagrama') },
      {
        label: 'Salvar como SVG (fundo claro)',
        onSelect: () => void saveSvg(content, fileName ?? 'diagrama'),
      },
      'separator',
      {
        label: 'Enviar para uma nota',
        onSelect: () =>
          useNav.getState().send({
            to: 'notes',
            name: fileName ?? 'Diagrama',
            content: `# ${fileName ?? 'Diagrama'}\n\n\`\`\`mermaid\n${content.trim()}\n\`\`\`\n`,
          }),
      },
      { label: 'Copiar código Mermaid', onSelect: () => void copyText(content) },
    ])
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Diagramas"
        context={
          path && (
            <>
              <span className="max-w-[260px] truncate text-[13px] font-semibold" title={`Diagramas/${path}`}>
                {fileName}
              </span>
              {status === 'salvo' ? (
                <Status tone="ok">salvo</Status>
              ) : (
                <span className="text-xs text-warn">{status}</span>
              )}
            </>
          )
        }
        actions={
          <>
            <Button icon={<Download size={14} />} disabled={!path || !result?.ok} onClick={exportMenu}>
              Exportar
            </Button>
            <Button
              variant="primary"
              icon={<Plus size={14} />}
              onClick={() => void createFrom(MERMAID_TEMPLATES[0])}
            >
              Novo diagrama
            </Button>
          </>
        }
      />
      <DiagramModeTabs />
      <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-6 py-2.5">
        <span className="pr-1 text-xs text-ink-faint">Começar de um modelo</span>
        {MERMAID_TEMPLATES.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => void createFrom(t)}
            className="h-7 rounded-full border border-line px-3 text-xs font-medium text-ink-muted hover:border-hue/45 hover:bg-hue/10 hover:text-hue"
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1">
        <ResizablePane
          as="aside"
          id="mermaid.files"
          side="left"
          label="arquivos"
          defaultSize={220}
          min={160}
          max={420}
          className="flex flex-col border-r border-line"
        >
          <LibraryTree
            area={AREA}
            title="Arquivos"
            rootLabel="Diagramas"
            fileFilter={isMermaidFile}
            activeFile={path}
            onOpenFile={(p) => void useMermaid.getState().open(p)}
            newFile={{
              label: 'Novo diagrama Mermaid',
              defaultName: 'diagrama.mmd',
              content: MERMAID_TEMPLATES[0].code,
            }}
            importFilters={[{ name: 'Mermaid', extensions: ['mmd', 'mermaid'] }]}
            fileIcon={() => <Workflow size={14} />}
            className="flex-1"
          />
        </ResizablePane>

        {path ? (
          <>
            <ResizablePane
              id="mermaid.code"
              side="left"
              label="código"
              defaultSize={440}
              min={240}
              max={1100}
              rest={500}
              className="flex flex-col border-r border-line"
            >
              <CodeEditor
                label="Código Mermaid"
                value={content}
                onChange={(v) => useMermaid.getState().setContent(v)}
                language="mermaid"
                className="min-h-0 flex-1"
              />
              <footer className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-1.5 text-xs text-ink-faint">
                {result?.ok === false ? (
                  <span className="flex min-w-0 items-center gap-1.5 text-danger" role="alert">
                    <span className="h-1.5 w-1.5 flex-none rounded-full bg-danger" />
                    <span className="truncate" title={result.error}>
                      {result.error}
                    </span>
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-ok" />
                    Sem erros
                  </span>
                )}
                {result?.ok && <span>{MERMAID_KIND[result.kind] ?? result.kind}</span>}
                <span className="flex-1" />
                <a
                  href="https://mermaid.js.org/intro/syntax-reference.html"
                  target="_blank"
                  rel="noreferrer"
                  className="hover:text-ink"
                >
                  Sintaxe
                </a>
              </footer>
            </ResizablePane>
            <PanZoom ref={panZoom} resetKey={path} className="min-w-0 flex-1 bg-surface-1">
              <div ref={previewRef} className="bg-surface-1 p-4">
                <MermaidView code={content} delay={250} natural onResult={setResult} />
              </div>
            </PanZoom>
          </>
        ) : (
          <EmptyState />
        )}
      </div>
    </div>
  )
}

function EmptyState() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <Workflow size={28} className="text-hue" />
      <h2 className="text-base font-semibold">Diagramas Mermaid</h2>
      <p className="max-w-md text-ink-muted">
        Sequência, fluxograma, classes, estados, atividades, ER, Gantt e mapas mentais escritos em texto.
        Escolha um modelo acima para começar, ou abra um arquivo .mmd da lista.
      </p>
      <div className="flex flex-wrap justify-center gap-2 pt-1">
        {MERMAID_TEMPLATES.slice(0, 4).map((t) => (
          <Button key={t.id} size="sm" onClick={() => void createFrom(t)}>
            {t.label}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** Cria um .mmd a partir do modelo na pasta escolhida (ou em Diagramas/Mermaid) e abre. */
async function createFrom(template: MermaidTemplate): Promise<void> {
  const lib = useLibrary.getState()
  let folder = lib.currentFolder[AREA] ?? ''
  if (!folder) {
    const exists = lib.trees[AREA]?.children?.some((c) => c.kind === 'folder' && c.name === FOLDER)
    if (!exists) await lib.createFolder(AREA, '', FOLDER)
    folder = FOLDER
  }
  const name = await prompt({
    title: `Novo diagrama · ${template.label}`,
    label: 'Nome do arquivo',
    defaultValue: `${template.file}.mmd`,
    validate: (v) => validateName(v) ?? (isMermaidFile(v) ? null : 'Use a extensão .mmd'),
  })
  if (!name) return
  const path = await lib.createFile(AREA, folder, name, template.code)
  if (path) {
    lib.setCurrentFolder(AREA, folder)
    await useMermaid.getState().open(path)
  }
}

async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text)
  toast.success('Código copiado')
}

async function pngOf(el: HTMLElement | null): Promise<string> {
  if (!el) throw new Error('Nada para exportar.')
  const bg = getComputedStyle(el).backgroundColor
  return toPng(el, { pixelRatio: 2, backgroundColor: bg, cacheBust: true })
}

async function copyImage(el: HTMLElement | null): Promise<void> {
  try {
    const blob = await (await fetch(await pngOf(el))).blob()
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    toast.success('Imagem copiada')
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

async function savePng(el: HTMLElement | null, name: string): Promise<void> {
  try {
    const a = document.createElement('a')
    a.href = await pngOf(el)
    a.download = `${name}.png`
    a.click()
  } catch (err) {
    toast.error(errorMessage(err))
  }
}

/** SVG sempre com fundo claro, para colar em documentos. */
async function saveSvg(code: string, name: string): Promise<void> {
  const result = await renderMermaid(code, { background: 'paper' })
  if (!result.ok) return void toast.error(result.error)
  const saved = await api.files.saveAs(`${name}.svg`, result.svg, [{ name: 'SVG', extensions: ['svg'] }])
  // Volta o desenho da tela para o tema do app.
  await renderMermaid(code)
  if (saved) toast.success(`Salvo em ${saved}`)
}
