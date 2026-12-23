import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Check,
  ChevronDown,
  FolderOpen,
  ImagePlus,
  Maximize2,
  Minimize2,
  PanelLeft,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  ATTACHMENTS_FOLDER,
  DOC_STATUSES,
  STATUS_LABEL,
  imagesIn,
  insertMissingSections,
  isDocStatus,
  sectionsOf,
  structureOf,
  type StructureItem,
} from '@shared/docs'
import { normalizeTags } from '@shared/frontmatter'
import { joinRel, parentOf } from '@shared/library'
import { IconButton } from '@/components/ui/Button'
import { findNode, useLibrary } from '@/platform/library/library-store'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { DOC_TYPES, typeInfo, type DocTypeInfo } from './doc-types'
import { loadAsset, resolveTarget } from './doc-render'
import { deleteDoc, renameDoc, titleOf } from './doc-actions'
import { useDocs } from './docs-store'
import { ModeSwitch } from './DocsChrome'
import { Popover, StatusDot, TypeBadge } from './parts'

const AREA = 'docs'
const FIELD =
  'h-8 w-full rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] outline-hidden focus:border-ink-faint'

interface DocBarProps {
  path: string
  /** Modelo do tipo do documento, ou null (documento livre / modelo apagado). */
  template: string | null
  files: string[]
  folders: string[]
  customTypes: DocTypeInfo[]
  /** Data da última alteração em disco (ms). */
  mtime: number
  /** Vai até a seção: `index` é a posição entre as seções do documento, `line` a linha do título. */
  onGoto: (index: number, line: number) => void
  onAttach: () => void
}

/** Uma linha só: lista, tipo, status, modo e os botões Estrutura, Anexos e Detalhes. */
export function DocBar({
  path,
  template,
  files,
  folders,
  customTypes,
  mtime,
  onGoto,
  onAttach,
}: DocBarProps) {
  const { meta, body, listOpen, focus } = useDocs()
  const title = titleOf(path)

  // Estrutura e anexos são contas sobre o texto inteiro: recalcula um pouco depois de parar de digitar.
  const [settled, setSettled] = useState(body)
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(body), 250)
    return () => window.clearTimeout(id)
  }, [body])
  const sections = useMemo(() => sectionsOf(settled), [settled])
  const structure = useMemo(() => (template ? structureOf(template, settled) : null), [template, settled])
  const images = useMemo(() => imagesIn(settled), [settled])

  const goto = (item: StructureItem, close: () => void) => {
    if (item.line === undefined) return
    const index = sections.findIndex((s) => s.line === item.line)
    onGoto(Math.max(index, 0), item.line)
    close()
  }
  const missing = structure?.items.filter((i) => i.state === 'missing').length ?? 0

  return (
    <div className="flex flex-none flex-wrap items-center gap-x-1.5 gap-y-2 border-b border-line px-3 py-2">
      {!focus && (
        <IconButton
          label={listOpen ? 'Esconder a lista (Ctrl+B)' : 'Mostrar a lista (Ctrl+B)'}
          aria-pressed={listOpen}
          className={cn('h-8 w-8 flex-none', listOpen && 'border border-line bg-surface-2 text-ink')}
          onClick={() => useDocs.getState().toggleList()}
        >
          <PanelLeft size={16} />
        </IconButton>
      )}
      <TypeBadge type={meta.type} />
      {focus && (
        <button
          type="button"
          title="Renomear (o título é o nome do arquivo)"
          onClick={() => void renameDoc(path)}
          className="min-w-0 truncate rounded-sm px-1 text-left text-[13px] font-semibold hover:bg-surface-2"
        >
          {title}
        </button>
      )}

      <label className="relative flex h-7 flex-none items-center gap-1.5 rounded-lg border border-line bg-surface-1 pl-2.5 pr-1.5 text-xs font-medium hover:border-ink-faint">
        <StatusDot status={meta.status} />
        <span className="whitespace-nowrap">{STATUS_LABEL[meta.status]}</span>
        <ChevronDown size={12} className="text-ink-faint" />
        <select
          aria-label="Status do documento"
          value={meta.status}
          onChange={(e) =>
            isDocStatus(e.target.value) && useDocs.getState().patchMeta({ status: e.target.value })
          }
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {DOC_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <ModeSwitch />
      <div className="ml-auto flex items-center gap-1.5">
        <Popover
          title={structure ? `Estrutura do ${typeInfo(meta.type).label}` : 'Seções do documento'}
          label={
            structure
              ? `Estrutura ${structure.filled} de ${structure.items.length}`
              : `Seções ${sections.length}`
          }
        >
          {(close) => (
            <div className="flex flex-col gap-1.5">
              <div className="text-xs font-semibold text-ink-faint">
                {structure
                  ? `Estrutura do ${typeInfo(meta.type).label} · clique para ir à seção`
                  : 'Seções · clique para ir'}
              </div>
              {(structure?.items ?? []).map((item, i) => (
                <StructureRow key={`t${i}`} item={item} onClick={() => goto(item, close)} />
              ))}
              {structure && structure.others.length > 0 && (
                <div className="pt-1.5 text-xs font-semibold text-ink-faint">Outras seções</div>
              )}
              {(structure
                ? structure.others
                : sections.map<StructureItem>((s) => ({
                    title: s.title,
                    state: s.body ? 'filled' : 'empty',
                    line: s.line,
                  }))
              ).map((item, i) => (
                <StructureRow key={`o${i}`} item={item} plain onClick={() => goto(item, close)} />
              ))}
              {!structure && sections.length === 0 && (
                <p className="text-ink-muted">Nenhum título “## …” ainda.</p>
              )}
              {structure && missing > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const s = useDocs.getState()
                    s.setBody(insertMissingSections(template!, s.body, title, s.meta.author))
                    close()
                  }}
                  className="flex items-center gap-1 pt-1 text-left text-xs text-hue hover:underline"
                >
                  <Plus size={12} />
                  {missing === 1 ? 'Inserir a seção que falta' : `Inserir as ${missing} seções que faltam`}
                </button>
              )}
              {structure && (
                <p className="border-t border-line pt-2 text-[11px] leading-snug text-ink-faint">
                  Marcada: já tem texto seu. Vazia: ainda está com o texto do modelo. Tracejada: não está no
                  documento.
                </p>
              )}
            </div>
          )}
        </Popover>

        <Popover
          title="Anexos (imagens do documento)"
          label={images.length ? `Anexos ${images.length}` : 'Anexos'}
          width="w-[320px]"
        >
          {(close) => (
            <div className="flex flex-col gap-2">
              <div className="text-xs font-semibold text-ink-faint">Imagens neste documento</div>
              {images.length === 0 && (
                <p className="text-ink-muted">Nenhuma. Cole (Ctrl+V) ou arraste uma imagem para o texto.</p>
              )}
              {images.map((img) => (
                <Attachment key={img} target={img} path={path} files={files} />
              ))}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    close()
                    onAttach()
                  }}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface-2 text-[13px] font-medium hover:bg-surface-3"
                >
                  <ImagePlus size={14} /> Anexar imagem…
                </button>
                <IconButton
                  label="Abrir a pasta de anexos"
                  className="h-8 w-8 border border-line"
                  onClick={() => void revealAttachments(path)}
                >
                  <FolderOpen size={14} />
                </IconButton>
              </div>
            </div>
          )}
        </Popover>

        <Popover title="Detalhes do documento" label="Detalhes" width="w-[340px]">
          {(close) => (
            <div className="flex flex-col gap-2.5">
              <Field label="Tipo">
                <select
                  value={meta.type}
                  onChange={(e) => useDocs.getState().patchMeta({ type: e.target.value })}
                  className={FIELD}
                >
                  <option value="">Sem tipo (documento livre)</option>
                  {[...DOC_TYPES, ...customTypes].map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label} · {t.name}
                    </option>
                  ))}
                  {meta.type && ![...DOC_TYPES, ...customTypes].some((t) => t.id === meta.type) && (
                    <option value={meta.type}>{typeInfo(meta.type).name} (modelo não encontrado)</option>
                  )}
                </select>
              </Field>
              <Field label="Autor">
                <input
                  value={meta.author}
                  onChange={(e) => useDocs.getState().patchMeta({ author: e.target.value })}
                  className={FIELD}
                />
              </Field>
              <TagsField key={path} tags={meta.tags} />
              <Field label="Descrição curta">
                <input
                  value={meta.description}
                  onChange={(e) => useDocs.getState().patchMeta({ description: e.target.value })}
                  className={FIELD}
                />
              </Field>
              <Field label="Pasta">
                <select
                  value={parentOf(path)}
                  onChange={(e) => {
                    close()
                    void moveDoc(path, e.target.value)
                  }}
                  className={FIELD}
                >
                  {[...new Set(['', parentOf(path), ...folders])].map((f) => (
                    <option key={f} value={f}>
                      {f || 'Sem pasta'}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex gap-2.5">
                <Field label="Criado em">
                  <input
                    type="date"
                    value={meta.created}
                    onChange={(e) => useDocs.getState().patchMeta({ created: e.target.value })}
                    className={FIELD}
                  />
                </Field>
                <Field label="Atualizado em">
                  <div className="flex h-8 items-center text-ink-muted">
                    {mtime ? new Date(mtime).toLocaleDateString('pt-BR') : 'agora'}
                  </div>
                </Field>
              </div>
              <div className="flex gap-2 border-t border-line pt-2.5">
                <button
                  type="button"
                  onClick={() => void api.library.reveal(AREA, path)}
                  className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-[13px] hover:bg-surface-2"
                >
                  <FolderOpen size={14} /> Mostrar na pasta
                </button>
                <button
                  type="button"
                  onClick={() => {
                    close()
                    void deleteDoc(path)
                  }}
                  className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line px-3 text-[13px] text-danger hover:bg-danger/10"
                >
                  <Trash2 size={14} /> Excluir
                </button>
              </div>
            </div>
          )}
        </Popover>

        <IconButton
          label={focus ? 'Sair do modo foco (Esc)' : 'Modo foco: só o documento (Ctrl+Shift+F)'}
          aria-pressed={focus}
          className={cn('h-8 w-8 flex-none', focus && 'border border-line bg-surface-2 text-ink')}
          onClick={() => useDocs.getState().setFocus(!focus)}
        >
          {focus ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </IconButton>
      </div>
    </div>
  )
}

async function moveDoc(from: string, folder: string): Promise<void> {
  if (folder === parentOf(from)) return
  await useDocs.getState().flush()
  // As imagens ficam onde estão: o documento continua achando pelo nome do arquivo.
  await useLibrary.getState().move(AREA, from, folder)
}

function StructureRow({
  item,
  plain,
  onClick,
}: {
  item: StructureItem
  plain?: boolean
  onClick: () => void
}) {
  const missing = item.state === 'missing'
  return (
    <button
      type="button"
      disabled={missing}
      onClick={onClick}
      title={
        missing
          ? 'Não está no documento'
          : item.state === 'empty'
            ? 'Ainda com o texto do modelo (ou vazia)'
            : 'Preenchida'
      }
      className={cn(
        'flex items-center gap-2 rounded-sm text-left',
        missing
          ? 'text-ink-faint'
          : item.state === 'empty'
            ? 'text-ink-muted hover:text-ink'
            : 'hover:text-hue',
      )}
    >
      {!plain && (
        <span
          className={cn(
            'flex h-3.5 w-3.5 flex-none items-center justify-center rounded-full border-[1.5px]',
            item.state === 'filled' && 'border-ok bg-ok',
            item.state === 'empty' && 'border-ink-faint',
            missing && 'border-dashed border-ink-faint',
          )}
        >
          {item.state === 'filled' && <Check size={10} strokeWidth={3.5} className="text-bg" />}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{item.title}</span>
    </button>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-ink-muted">
      {label}
      {children}
    </label>
  )
}

/** Tags separadas por vírgula; grava ao sair do campo para não brigar com a digitação. */
function TagsField({ tags }: { tags: string[] }) {
  const [text, setText] = useState(tags.join(', '))
  return (
    <Field label="Tags (separadas por vírgula)">
      <input
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          useDocs.getState().patchMeta({ tags: normalizeTags(e.target.value.split(',')) })
        }}
        className={FIELD}
      />
    </Field>
  )
}

function Attachment({ target, path, files }: { target: string; path: string; files: string[] }) {
  const resolved = resolveTarget(target, path, files)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setUrl(null)
    if (resolved)
      void loadAsset(resolved).then(
        (u) => alive && setUrl(u),
        () => undefined,
      )
    return () => {
      alive = false
    }
  }, [resolved])
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-10 w-14 flex-none items-center justify-center overflow-hidden rounded-md border border-line bg-surface-1">
        {url && <img src={url} alt="" className="max-h-full max-w-full object-contain" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate">{target.split('/').pop()}</div>
        <div className={cn('truncate text-xs', resolved ? 'text-ink-faint' : 'text-danger')}>
          {resolved ? `Docs/${resolved}` : 'Arquivo não encontrado'}
        </div>
      </div>
      {resolved && (
        <IconButton label="Mostrar na pasta" onClick={() => void api.library.reveal(AREA, resolved)}>
          <FolderOpen size={14} />
        </IconButton>
      )}
    </div>
  )
}

async function revealAttachments(path: string): Promise<void> {
  const folder = joinRel(parentOf(path), ATTACHMENTS_FOLDER)
  const exists = findNode(useLibrary.getState().trees[AREA], folder) !== undefined
  await api.library.reveal(AREA, exists ? folder : parentOf(path))
}
