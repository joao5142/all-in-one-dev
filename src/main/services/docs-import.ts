import { promises as fs, type Dirent } from 'node:fs'
import path from 'node:path'
import {
  ATTACHMENTS_FOLDER,
  CUSTOM_PREFIX,
  TEMPLATES_FOLDER,
  fileNameFor,
  legacyToMarkdown,
  parseDoc,
  type LegacyDoc,
  type LegacyImportResult,
} from '../../shared/docs'
import { joinRel, validateName } from '../../shared/library'
import type { LibraryService } from './library-service'

const AREA = 'docs'
const MAX_DOC_BYTES = 20 * 1024 * 1024

interface LegacyCustomType {
  key?: unknown
  name?: unknown
  label?: unknown
  template?: unknown
}

/** Mesma regra do app antigo para o nome da pasta de anexos de um documento. */
const attachId = (id: string): string => id.replace(/[^a-z0-9_-]/gi, '_').slice(0, 200) || 'unknown'

async function readJson<T>(file: string): Promise<T> {
  const stat = await fs.stat(file)
  if (stat.size > MAX_DOC_BYTES) throw new Error('arquivo grande demais')
  return JSON.parse(await fs.readFile(file, 'utf8')) as T
}

async function listDir(dir: string): Promise<Dirent[]> {
  try {
    return await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

/** Ids (do app antigo) que já estão no Docs, para não importar duas vezes. */
async function importedIds(library: LibraryService): Promise<Set<string>> {
  const ids = new Set<string>()
  for (const entry of await library.scan(AREA, ['md'])) {
    for (const line of parseDoc(entry.text).meta.extra) {
      const m = /^id\s*:\s*(.+)$/.exec(line)
      if (m) ids.add(m[1].trim())
    }
  }
  return ids
}

/**
 * Copia os documentos do Tech Lead Docs (`<id>.json`, na raiz e em subpastas)
 * para `Docs/` como Markdown. A pasta de origem só é LIDA. As imagens de
 * `.attachments/<id>/` vão para `<pasta>/anexos/` e os links são reescritos.
 * `customTypesFile` (opcional) é o `custom-types.json` do app antigo: cada
 * tipo vira um arquivo em `Docs/Modelos/`.
 */
export async function importLegacyDocs(
  library: LibraryService,
  source: string,
  customTypesFile?: string,
): Promise<LegacyImportResult> {
  const result: LegacyImportResult = { source, imported: 0, skipped: 0, images: 0, templates: 0, failed: [] }
  const known = await importedIds(library)

  // Modelos do usuário primeiro: os documentos citam o tipo pelo nome do modelo.
  const customNames = new Map<string, string>()
  if (customTypesFile) {
    try {
      const list = await readJson<LegacyCustomType[]>(customTypesFile)
      const existing = new Set(
        (await listDir(library.resolve(AREA, TEMPLATES_FOLDER))).map((e) => e.name.toLowerCase()),
      )
      for (const type of Array.isArray(list) ? list : []) {
        const key = typeof type.key === 'string' ? type.key : ''
        const template = typeof type.template === 'string' ? type.template : ''
        if (!key || !template) continue
        const name = fileNameFor(typeof type.name === 'string' && type.name ? type.name : key)
        customNames.set(key, name)
        if (existing.has(`${name}.md`.toLowerCase())) continue
        await library.create(AREA, TEMPLATES_FOLDER, `${name}.md`, 'file', template)
        result.templates++
      }
    } catch {
      // Sem modelos próprios (ou arquivo ilegível): segue só com os documentos.
    }
  }

  const folders: Array<{ dir: string; target: string }> = [{ dir: source, target: '' }]
  for (const entry of await listDir(source)) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue
    if (validateName(entry.name) !== null) continue
    folders.push({ dir: path.join(source, entry.name), target: entry.name })
  }

  for (const { dir, target } of folders) {
    for (const entry of await listDir(dir)) {
      if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.json')) continue
      const file = path.join(dir, entry.name)
      try {
        const doc = await readJson<LegacyDoc>(file)
        if (!doc || typeof doc !== 'object' || typeof doc.content !== 'string') continue
        const id = typeof doc.id === 'string' ? doc.id : ''
        if (id && known.has(id)) {
          result.skipped++
          continue
        }

        const attachments: Record<string, string> = {}
        if (id) {
          const from = path.join(source, '.attachments', attachId(id))
          const files = (await listDir(from)).filter((e) => e.isFile()).map((e) => path.join(from, e.name))
          if (files.length) {
            const copied = await library.importFiles(AREA, joinRel(target, ATTACHMENTS_FOLDER), files)
            files.forEach(
              (src, i) =>
                (attachments[path.basename(src)] = `${ATTACHMENTS_FOLDER}/${copied[i].split('/').pop()}`),
            )
            result.images += copied.length
          }
        }

        if (typeof doc.type === 'string' && doc.type.startsWith(CUSTOM_PREFIX)) {
          const key = doc.type.slice(CUSTOM_PREFIX.length)
          doc.type = CUSTOM_PREFIX + (customNames.get(key) ?? key)
        }
        const { name, content } = legacyToMarkdown(doc, attachments)
        await library.create(AREA, target, name, 'file', content)
        if (id) known.add(id)
        result.imported++
      } catch (err) {
        result.failed.push(
          `${joinRel(target, entry.name)}: ${err instanceof Error ? err.message : String(err)}`,
        )
      }
    }
  }
  return result
}
