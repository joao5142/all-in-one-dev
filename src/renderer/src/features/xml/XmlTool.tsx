import { useMemo, useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { Braces, FileCode2, FolderOpen, Import, Save, Send, X } from 'lucide-react'
import { baseName, validateName } from '@shared/library'
import { useNav } from '@/app/nav-store'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { Button, IconButton } from '@/components/ui/Button'
import { HeaderSelect, PageHeader } from '@/components/ui/PageHeader'
import { Status } from '@/components/ui/Status'
import { EmptyState } from '@/components/ui/EmptyState'
import { prompt } from '@/components/ui/dialogs'
import { Tabs } from '@/components/ui/Tabs'
import { toast } from '@/lib/toast'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { flattenFiles, useLibrary } from '@/platform/library/library-store'
import { LibraryTree } from '@/platform/library/LibraryTree'
import { useOpenRequest } from '@/platform/library/useOpenRequest'
import { useTransfer } from '@/platform/library/useTransfer'
import { IssueList } from './components/IssueList'
import { SummaryView } from './components/SummaryView'
import { XPathView } from './components/XPathView'
import { XmlTreeView } from './components/XmlTreeView'
import {
  buildReport,
  detectProfile,
  formatXml,
  parseRuleSet,
  parseXml,
  toTree,
  validateWellFormed,
  validateXml,
  xmlToJson,
  type RuleSet,
  type ValidationResult,
} from './lib/xml'
import { useXml } from './xml-store'

type Tab = 'tree' | 'source' | 'xpath' | 'validation' | 'summary'
const AREA = 'xml'
const XML_FILTER = [{ name: 'XML', extensions: ['xml'] }]

export function XmlTool() {
  const { files, activeId, rulePath, add, setActive, close, setResult, setRulePath, updateLibraryPath } =
    useXml()
  const xmlTree = useLibrary((s) => s.trees.xml)
  const [tab, setTab] = useState<Tab>('tree')
  const [query, setQuery] = useState('')
  const [expandAll, setExpandAll] = useState(false)
  const [treeKey, setTreeKey] = useState(0)
  const active = files.find((f) => f.id === activeId) ?? null
  const ruleFiles = flattenFiles(xmlTree).filter((f) => f.name.toLowerCase().endsWith('.json'))

  const parsed = useMemo(() => {
    if (!active) return null
    const { doc, error } = parseXml(active.content)
    return { tree: doc ? toTree(doc.documentElement) : null, error }
  }, [active])
  const profile = useMemo(() => (active ? detectProfile(active.content) : null), [active])

  const issueMap = useMemo(() => {
    const map = new Map<string, 'error' | 'warning'>()
    for (const w of active?.result?.warnings ?? []) if (w.location) map.set(w.location, 'warning')
    for (const e of active?.result?.errors ?? []) if (e.location) map.set(e.location, 'error')
    return map
  }, [active])

  const openFromLibrary = async (path: string) => {
    if (!path.toLowerCase().endsWith('.xml')) return
    try {
      add([{ name: baseName(path), content: await api.library.read(AREA, path), libraryPath: path }])
      useNav.getState().touchRecent(AREA, path)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  useOpenRequest(AREA, (p) => void openFromLibrary(p))
  useTransfer('xml', (t) => add([{ name: t.name ?? 'colado.xml', content: t.content }]))

  const openFromDisk = async (folder: boolean) => {
    const opened = folder ? await api.files.openFolder(['xml']) : await api.files.open(XML_FILTER, true)
    if (folder && opened.length === 0) toast.info('Nenhum .xml nessa pasta.')
    add(opened.map((f) => ({ name: f.name, content: f.content, diskPath: f.path })))
  }

  /** Estrutura sempre; regras TISS quando o arquivo é TISS; regras próprias se escolhidas. */
  const run = async (kind: 'full' | 'wf', all = false) => {
    const targets = all ? files : active ? [active] : []
    if (targets.length === 0) return toast.info('Abra um XML primeiro.')
    let ruleSet: RuleSet | null = null
    if (kind === 'full' && rulePath) {
      try {
        ruleSet = parseRuleSet(await api.library.read(AREA, rulePath))
      } catch (err) {
        return toast.error(`Regras inválidas: ${errorMessage(err)}`)
      }
    }
    for (const f of targets) {
      const result: ValidationResult =
        kind === 'wf' ? validateWellFormed(f.content) : validateXml(f.content, ruleSet)
      setResult(f.id, result)
    }
    setTab('validation')
  }

  const toJson = () => {
    if (!active) return
    try {
      useNav.getState().send({
        to: 'code',
        content: xmlToJson(active.content),
        name: active.name.replace(/\.xml$/i, '.json'),
        format: 'json',
      })
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const importRules = async () => {
    const created = await api.library.importFiles(AREA, 'Regras', [
      { name: 'Regras JSON', extensions: ['json'] },
    ])
    if (created[0]) {
      await useLibrary.getState().refresh(AREA)
      setRulePath(created[0])
      toast.success('Regras importadas para XML/Regras.')
    }
  }

  const saveToLibrary = async () => {
    if (!active) return
    const folder = useLibrary.getState().currentFolder[AREA]
    const name = await prompt({
      title: 'Salvar XML na biblioteca',
      label: 'Nome',
      defaultValue: active.name,
      confirmLabel: 'Salvar',
      validate: validateName,
    })
    if (!name) return
    const created = await useLibrary.getState().createFile(AREA, folder, name, active.content)
    if (created) {
      updateLibraryPath(active.id, created)
      toast.success(`Salvo em XML/${created}`)
    }
  }

  const exportReport = () => {
    const report = buildReport(files.map((f) => ({ name: f.name, result: f.result })))
    void api.files.saveAs('relatorio-validacao.txt', report, [{ name: 'Texto', extensions: ['txt'] }])
  }

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="XML"
        context={
          <>
            {active && (
              <span className="max-w-[220px] truncate text-[13px] font-semibold">{active.name}</span>
            )}
            {profile && (
              <span
                title="Perfil reconhecido: a validação também confere as regras do padrão"
                className="rounded-full bg-hue/15 px-2 py-0.5 text-xs font-semibold text-hue"
              >
                {profile.label}
              </span>
            )}
            {active?.result &&
              (active.result.errors.length + active.result.warnings.length === 0 ? (
                <Status tone="ok">válido</Status>
              ) : (
                <>
                  {active.result.errors.length > 0 && (
                    <Status tone="danger">
                      {active.result.errors.length} {active.result.errors.length === 1 ? 'erro' : 'erros'}
                    </Status>
                  )}
                  {active.result.warnings.length > 0 && (
                    <Status tone="warn">
                      {active.result.warnings.length}{' '}
                      {active.result.warnings.length === 1 ? 'aviso' : 'avisos'}
                    </Status>
                  )}
                </>
              ))}
            <HeaderSelect
              label="Regras próprias"
              value={rulePath ?? ''}
              onChange={(v) => setRulePath(v || null)}
            >
              <option value="">Sem regras próprias</option>
              {ruleFiles.map((f) => (
                <option key={f.path} value={f.path}>
                  Regras: {f.path}
                </option>
              ))}
            </HeaderSelect>
          </>
        }
        actions={
          <>
            <Button icon={<FileCode2 size={14} />} onClick={() => void openFromDisk(false)}>
              Abrir XML
            </Button>
            <Button variant="primary" onClick={() => void run('full')} disabled={!active}>
              Validar
            </Button>
          </>
        }
        menu={[
          {
            label: 'Abrir pasta com XMLs',
            icon: <FolderOpen size={14} />,
            onSelect: () => void openFromDisk(true),
          },
          { label: 'Validar só a estrutura', disabled: !active, onSelect: () => void run('wf') },
          ...(files.length > 1 ? [{ label: 'Validar todos', onSelect: () => void run('full', true) }] : []),
          'separator',
          {
            label: 'Importar regras (JSON)',
            icon: <Import size={14} />,
            onSelect: () => void importRules(),
          },
          {
            label: 'Salvar na biblioteca',
            icon: <Save size={14} />,
            disabled: !active || !!active.libraryPath,
            onSelect: () => void saveToLibrary(),
          },
          { label: 'Exportar relatório', disabled: !files.some((f) => f.result), onSelect: exportReport },
          {
            label: 'Converter para JSON (abre no Código)',
            icon: <Braces size={14} />,
            disabled: !active,
            onSelect: toJson,
          },
          {
            label: 'Enviar para Código',
            icon: <Send size={14} />,
            disabled: !active,
            onSelect: () =>
              active && useNav.getState().send({ to: 'code', content: active.content, format: 'xml' }),
          },
        ]}
      />

      <div className="flex min-h-0 flex-1">
        <ResizablePane
          as="aside"
          id="xml.files"
          side="left"
          label="arquivos"
          defaultSize={232}
          min={180}
          max={480}
          className="flex flex-col border-r border-line"
        >
          <section className="flex max-h-[45%] min-h-[120px] flex-col">
            <h2 className="px-4 pb-1.5 pt-4 text-xs font-semibold text-ink-faint">
              Arquivos abertos · {files.length}
            </h2>
            <ul className="min-h-0 flex-1 overflow-y-auto px-2">
              {files.map((f) => {
                const status = !f.result
                  ? 'aguardando'
                  : f.result.valid
                    ? 'válido'
                    : `${f.result.errors.length} erro(s)`
                return (
                  <li key={f.id} className="group flex items-center">
                    <button
                      type="button"
                      onClick={() => setActive(f.id)}
                      className={cn(
                        'flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left',
                        f.id === activeId ? 'bg-surface-2' : 'hover:bg-surface-2/60',
                      )}
                    >
                      <span className="truncate font-mono text-xs">{f.name}</span>
                      <span
                        className={cn(
                          'flex-none text-[11px]',
                          !f.result ? 'text-ink-faint' : f.result.valid ? 'text-ok' : 'text-danger',
                        )}
                      >
                        {status}
                      </span>
                    </button>
                    <IconButton
                      label={`Fechar ${f.name}`}
                      onClick={() => close(f.id)}
                      className="opacity-0 group-hover:opacity-100"
                    >
                      <X size={13} />
                    </IconButton>
                  </li>
                )
              })}
              {files.length === 0 && (
                <li className="px-2 py-1 text-xs text-ink-faint">Nenhum arquivo aberto.</li>
              )}
            </ul>
          </section>
          <LibraryTree
            area={AREA}
            title="Biblioteca XML"
            rootLabel="XML"
            fileFilter={(n) => /\.(xml|json)$/i.test(n)}
            activeFile={active?.libraryPath}
            onOpenFile={(p) => (p.toLowerCase().endsWith('.json') ? setRulePath(p) : void openFromLibrary(p))}
            importFilters={[{ name: 'XML e regras', extensions: ['xml', 'json'] }]}
            className="min-h-0 flex-1 border-t border-line"
          />
        </ResizablePane>

        <div className="flex min-w-0 flex-1 flex-col">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              {
                id: 'validation',
                label: 'Problemas',
                badge: active?.result
                  ? active.result.errors.length + active.result.warnings.length
                  : undefined,
              },
              { id: 'tree', label: 'Árvore' },
              { id: 'source', label: 'Código fonte' },
              { id: 'xpath', label: 'XPath' },
              { id: 'summary', label: 'Resumo' },
            ]}
          />
          {!active ? (
            <EmptyState title="Abra um arquivo XML para começar">
              <p>
                Qualquer XML: config, SOAP, NF-e, TISS, pom, RSS… Use “Abrir XML” ou escolha um arquivo da
                biblioteca à esquerda.
              </p>
            </EmptyState>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              {tab === 'tree' && (
                <div className="flex flex-col gap-3 px-6 py-4">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setExpandAll(true)
                        setTreeKey((k) => k + 1)
                      }}
                    >
                      Expandir tudo
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        setExpandAll(false)
                        setTreeKey((k) => k + 1)
                      }}
                    >
                      Recolher tudo
                    </Button>
                    <input
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      aria-label="Buscar na árvore"
                      placeholder="Buscar tag ou valor…"
                      className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3"
                    />
                  </div>
                  {parsed?.tree ? (
                    <XmlTreeView
                      key={treeKey}
                      node={parsed.tree}
                      issues={issueMap}
                      expandAll={expandAll}
                      query={query}
                    />
                  ) : (
                    <p className="text-danger">XML mal-formado: {parsed?.error}</p>
                  )}
                </div>
              )}
              {tab === 'source' && (
                <CodeEditor
                  label="Código fonte do XML"
                  value={formatXmlSafe(active.content)}
                  onChange={() => undefined}
                  readOnly
                  language="xml"
                  className="h-full"
                />
              )}
              {tab === 'validation' && <IssueList result={active.result} />}
              {tab === 'xpath' && <XPathView content={active.content} />}
              {tab === 'summary' && <SummaryView content={active.content} profile={profile} />}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function formatXmlSafe(content: string): string {
  // Arquivos já indentados ficam como estão.
  return content.includes('\n') ? content : formatXml(content)
}
