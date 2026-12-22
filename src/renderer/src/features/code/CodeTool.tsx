import { useDeferredValue, useMemo, useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { Copy, Download, FilePlus2, Import, Save, Send } from 'lucide-react'
import { extOf, stripExt, validateName } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { Button } from '@/components/ui/Button'
import type { MenuEntry } from '@/components/ui/context-menu'
import { PageHeader } from '@/components/ui/PageHeader'
import { Status } from '@/components/ui/Status'
import { confirm, prompt } from '@/components/ui/dialogs'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { copyText } from '@/lib/clipboard'
import { errorMessage } from '@/lib/errors'
import { useHotkey } from '@/lib/useHotkey'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { useLibrary } from '@/platform/library/library-store'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { remapPath, usePathChange } from '@/platform/library/usePathChange'
import { useTransfer } from '@/platform/library/useTransfer'
import { isDirty, useCode, type LangMode } from './code-store'
import { CompareView } from './components/CompareView'
import { JsonStructure } from './components/JsonStructure'
import { JsonTree } from './components/JsonTree'
import { LanguageSelect } from './components/LanguageSelect'
import { UtilitiesView } from './components/UtilitiesView'
import { SnippetsPanel } from './snippets/SnippetsPanel'
import { useCodeTab, type CodeTab } from './code-tab'
import { parseJsonLoose, removeNulls, sortKeys, toCsv, toYaml, type Json } from '@/lib/json-tools'
import {
  detectLanguage,
  formatCode,
  langExt,
  langFromFilename,
  langLabel,
  minifyCode,
} from '@/lib/langkit/langkit'

type Tab = CodeTab

const TAB_LABEL: Record<Tab, string> = {
  editor: 'Editor',
  compare: 'Comparar',
  utils: 'Utilitários',
  snippets: 'Snippets',
}
type Side = 'tree' | 'structure'

const AREA = 'codigo'

export function CodeTool() {
  const active = useNav((s) => s.tool) === 'code'
  const { tab, setTab } = useCodeTab()
  const [side, setSide] = useState<Side>('tree')
  const { path, content, langMode, setContent, setLangMode, loadFile, markSaved, newDraft } = useCode()
  const dirty = useCode(isDirty)
  // Árvore, validação e detecção usam o texto "atrasado": num arquivo grande, digitar não espera por elas.
  const deferred = useDeferredValue(content)
  const lang = langMode === 'auto' ? (path && langFromFilename(path)) || detectLanguage(deferred) : langMode
  const parsed = useMemo(
    () => (lang === 'json' && deferred.trim() ? parseJsonLoose(deferred) : null),
    [lang, deferred],
  )

  const confirmDiscard = async () =>
    !isDirty(useCode.getState()) ||
    confirm({
      title: 'Descartar alterações?',
      message: 'O arquivo atual tem alterações que não foram salvas.',
      confirmLabel: 'Descartar',
      danger: true,
    })

  const openFromLibrary = async (rel: string) => {
    if (rel === useCode.getState().path) return
    if (!(await confirmDiscard())) return
    try {
      loadFile(rel, await api.library.read(AREA, rel))
      useNav.getState().touchRecent(AREA, rel)
      setTab('editor')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  useOpenRequest(AREA, (p) => void openFromLibrary(p))
  usePathChange(AREA, (from, to) => {
    const next = remapPath(useCode.getState().path, from, to)
    if (next !== useCode.getState().path) useCode.setState({ path: next })
  })
  useTransfer('code', async (t) => {
    if (!(await confirmDiscard())) return
    newDraft(t.content, (t.format as LangMode | undefined) ?? 'auto')
    setTab('editor')
  })

  const save = async (forceNew = false) => {
    try {
      if (path && !forceNew) {
        await api.library.write(AREA, path, content)
        markSaved(path)
        toast.success('Salvo')
        return
      }
      const folder = useLibrary.getState().currentFolder[AREA]
      const suggested = path
        ? `${stripExt(path.split('/').pop() ?? 'arquivo')} cópia.${extOf(path)}`
        : `sem-titulo.${langExt(lang)}`
      const name = await prompt({
        title: folder ? `Salvar em "${folder}"` : 'Salvar na biblioteca (Codigo)',
        label: 'Nome do arquivo',
        defaultValue: suggested,
        confirmLabel: 'Salvar',
        validate: validateName,
      })
      if (!name) return
      const created = await useLibrary.getState().createFile(AREA, folder, name, content)
      if (created) {
        markSaved(created)
        useNav.getState().touchRecent(AREA, created)
        toast.success(`Salvo em ${created}`)
      }
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  useHotkey('s', () => void save(), active)
  useHotkey('s', () => void save(true), active, true)

  /** Aplica uma transformação no texto; JSON passa pelo parse tolerante. */
  const transform = (kind: 'format' | 'minify' | 'sort' | 'nulls' | 'yaml' | 'csv') => {
    try {
      if (lang !== 'json' || kind === 'format' || kind === 'minify') {
        if (lang === 'json') {
          const r = parseJsonLoose(content)
          if (!r.ok) throw new Error(`JSON inválido: ${r.error}`)
          setContent(kind === 'format' ? JSON.stringify(r.data, null, 2) : JSON.stringify(r.data))
        } else {
          setContent(kind === 'format' ? formatCode(lang, content) : minifyCode(lang, content))
        }
        return
      }
      const r = parseJsonLoose(content)
      if (!r.ok) throw new Error(`JSON inválido: ${r.error}`)
      const data: Json = r.data
      if (kind === 'sort') setContent(JSON.stringify(sortKeys(data), null, 2))
      if (kind === 'nulls') setContent(JSON.stringify(removeNulls(data), null, 2))
      if (kind === 'yaml') {
        setContent(toYaml(data))
        setLangMode('yaml')
      }
      if (kind === 'csv') {
        setContent(toCsv(data))
        setLangMode('text')
      }
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const importFromDisk = async () => {
    if (!(await confirmDiscard())) return
    const [file] = await api.files.open()
    if (file) newDraft(file.content, langFromFilename(file.name) ?? 'auto')
  }

  const sendItems = [
    {
      label: 'XML',
      disabled: lang !== 'xml',
      onSelect: () =>
        useNav.getState().send({ to: 'xml', content, name: path?.split('/').pop() ?? 'colado.xml' }),
    },
    {
      label: 'Diagramas (importar SQL/DBML)',
      disabled: lang !== 'sql' && !path?.endsWith('.dbml'),
      onSelect: () =>
        useNav.getState().send({ to: 'diagrams', content, format: path?.endsWith('.dbml') ? 'dbml' : 'sql' }),
    },
    {
      label: 'Notas (nova nota)',
      onSelect: () =>
        useNav.getState().send({
          to: 'notes',
          content: lang === 'markdown' ? content : `\`\`\`${lang}\n${content}\n\`\`\`\n`,
          name: path ? stripExt(path.split('/').pop() ?? '') : undefined,
        }),
    },
  ]

  const status = !content.trim()
    ? null
    : lang !== 'json'
      ? { ok: true, text: langLabel(lang) }
      : parsed?.ok
        ? { ok: true, text: parsed.tolerant ? 'JSON válido (formato JS corrigido)' : 'JSON válido' }
        : { ok: false, text: `JSON inválido: ${parsed && !parsed.ok ? parsed.error : ''}` }

  const fileName = path?.split('/').pop()
  const folder = path?.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null
  const menu: MenuEntry[] =
    tab !== 'editor'
      ? []
      : [
          { label: 'Minificar', onSelect: () => transform('minify') },
          ...(lang === 'json'
            ? [
                { label: 'Ordenar chaves', onSelect: () => transform('sort') },
                { label: 'Remover nulls', onSelect: () => transform('nulls') },
                { label: 'Converter para YAML', onSelect: () => transform('yaml') },
                { label: 'Converter para CSV', onSelect: () => transform('csv') },
              ]
            : []),
          'separator',
          {
            label: 'Novo rascunho',
            icon: <FilePlus2 size={14} />,
            onSelect: async () => (await confirmDiscard()) && newDraft(),
          },
          {
            label: 'Importar do computador',
            icon: <Import size={14} />,
            onSelect: () => void importFromDisk(),
          },
          {
            label: 'Exportar para o computador',
            icon: <Download size={14} />,
            onSelect: () => void api.files.saveAs(fileName ?? `arquivo.${langExt(lang)}`, content),
          },
          { label: 'Copiar tudo', icon: <Copy size={14} />, onSelect: () => void copyText(content) },
          { label: 'Salvar uma cópia', onSelect: () => void save(true) },
          'separator',
          ...sendItems.map((item) => ({
            ...item,
            label: `Enviar para ${item.label}`,
            icon: <Send size={14} />,
          })),
          'separator',
          { label: 'Comparar dois textos', onSelect: () => setTab('compare') },
        ]

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Código"
        context={
          tab !== 'editor' ? (
            <span className="text-ink-muted">{TAB_LABEL[tab]}</span>
          ) : (
            <>
              <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
                {folder && <span className="truncate text-ink-muted">{folder} /</span>}
                <span className="truncate font-semibold">{fileName ?? 'Rascunho'}</span>
                {dirty && <span className="text-xs text-warn">alterado</span>}
              </span>
              <LanguageSelect value={langMode} onChange={setLangMode} detected={lang} />
            </>
          )
        }
        actions={
          tab !== 'editor' ? null : (
            <>
              <Button
                icon={<Save size={14} />}
                onClick={() => void save()}
                title="Ctrl+S (Ctrl+Shift+S salva uma cópia)"
              >
                Salvar
              </Button>
              <Button variant="primary" onClick={() => transform('format')}>
                Formatar
              </Button>
            </>
          )
        }
        menu={menu}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'editor', label: 'Editor' },
          { id: 'compare', label: 'Comparar' },
          { id: 'utils', label: 'Utilitários' },
          { id: 'snippets', label: 'Snippets' },
        ]}
      />
      {tab === 'utils' ? (
        <UtilitiesView />
      ) : tab === 'snippets' ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-6">
          <SnippetsPanel />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <ResizablePane
            as="aside"
            id="code.files"
            side="left"
            label="arquivos"
            defaultSize={232}
            min={160}
            max={480}
            className="flex flex-col border-r border-line"
          >
            <LibraryTree
              area={AREA}
              title="Arquivos salvos"
              rootLabel="Codigo"
              activeFile={path}
              onOpenFile={(p) => void openFromLibrary(p)}
              newFile={{ label: 'Novo arquivo', defaultName: 'novo.json', content: '' }}
              className="flex-1"
            />
          </ResizablePane>

          <div className="flex min-w-0 flex-1 flex-col">
            {tab === 'compare' ? (
              <CompareView />
            ) : (
              <>
                <div className="flex min-h-0 flex-1">
                  <CodeEditor
                    label="Editor de código"
                    value={content}
                    onChange={setContent}
                    language={lang}
                    placeholder="Cole ou digite JSON, SQL, JS, HTML, XML, CSS, YAML ou Markdown…"
                    className="min-w-0 flex-1"
                  />
                  {parsed?.ok && (
                    <ResizablePane
                      as="aside"
                      id="code.tree"
                      side="right"
                      label="árvore"
                      defaultSize={420}
                      min={260}
                      max={1000}
                      className="flex flex-col border-l border-line bg-surface-1"
                    >
                      <Tabs
                        value={side}
                        onChange={setSide}
                        className="px-4"
                        items={[
                          { id: 'tree', label: 'Árvore' },
                          { id: 'structure', label: 'Estrutura' },
                        ]}
                      />
                      <div className="min-h-0 flex-1 overflow-auto p-4">
                        {side === 'tree' ? (
                          <JsonTree data={parsed.data} />
                        ) : (
                          <JsonStructure data={parsed.data} raw={content} />
                        )}
                      </div>
                    </ResizablePane>
                  )}
                </div>

                <footer className="flex flex-wrap items-center gap-4 border-t border-line px-6 py-1.5 text-xs text-ink-muted">
                  {status && <Status tone={status.ok ? 'ok' : 'danger'}>{status.text}</Status>}
                  <span>{content.split('\n').length} linhas</span>
                  <span className="flex-1" />
                  {!path && <span>Rascunho: ainda não salvo na biblioteca</span>}
                </footer>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
