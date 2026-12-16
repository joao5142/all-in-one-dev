import { promises as fs } from 'node:fs'
import path from 'node:path'
import {
  AREA_FOLDER,
  LIBRARY_AREAS,
  baseName,
  extOf,
  joinRel,
  parentOf,
  stripExt,
  validateName,
  type LibraryArea,
  type LibraryEntry,
  type LibraryNode,
} from '../../shared/library'
import { excerptOf, parseNote } from '../../shared/frontmatter'

/** Pastas e arquivos que nunca aparecem na árvore. */
const HIDDEN = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db', 'desktop.ini'])
const SCAN_MAX_BYTES = 512 * 1024
const ASSET_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
}
const TEXT_EXTENSIONS = new Set([
  'md',
  'markdown',
  'txt',
  'json',
  'sql',
  'js',
  'ts',
  'tsx',
  'jsx',
  'html',
  'xml',
  'css',
  'yaml',
  'yml',
  'dbml',
  'py',
  'sh',
  'cs',
  'java',
  'go',
  'rs',
  'php',
  'log',
  'csv',
  'ini',
  'env',
])

export class LibraryError extends Error {}

/**
 * Operações de arquivo da biblioteca. Toda entrada vinda da interface é um
 * caminho relativo; `resolve` garante que ele nunca sai da pasta da área.
 */
export class LibraryService {
  constructor(private root: string) {}

  getRoot(): string {
    return this.root
  }

  setRoot(root: string): void {
    this.root = root
  }

  areaDir(area: LibraryArea): string {
    return path.join(this.root, AREA_FOLDER[area])
  }

  /** Cria as pastas das áreas (e a de regras do XML) se ainda não existirem. */
  async ensureStructure(): Promise<void> {
    for (const area of LIBRARY_AREAS) await fs.mkdir(this.areaDir(area), { recursive: true })
    await fs.mkdir(path.join(this.areaDir('xml'), 'Regras'), { recursive: true })
  }

  /** Converte caminho relativo em absoluto, recusando qualquer coisa fora da área. */
  resolve(area: LibraryArea, rel: string): string {
    const base = path.resolve(this.areaDir(area))
    const target = path.resolve(base, ...rel.split('/').filter(Boolean))
    if (target !== base && !target.startsWith(base + path.sep)) {
      throw new LibraryError('Caminho fora da biblioteca.')
    }
    return target
  }

  async tree(area: LibraryArea): Promise<LibraryNode> {
    const dir = this.areaDir(area)
    await fs.mkdir(dir, { recursive: true })
    const stat = await fs.stat(dir)
    return {
      kind: 'folder',
      name: AREA_FOLDER[area],
      path: '',
      mtime: stat.mtimeMs,
      size: 0,
      children: await this.readDir(dir, ''),
    }
  }

  private async readDir(abs: string, rel: string): Promise<LibraryNode[]> {
    const entries = await fs.readdir(abs, { withFileTypes: true })
    const nodes: LibraryNode[] = []
    for (const entry of entries) {
      if (HIDDEN.has(entry.name) || entry.name.startsWith('.')) continue
      const childAbs = path.join(abs, entry.name)
      const childRel = joinRel(rel, entry.name)
      const stat = await fs.stat(childAbs).catch(() => null)
      if (!stat) continue
      if (entry.isDirectory()) {
        nodes.push({
          kind: 'folder',
          name: entry.name,
          path: childRel,
          mtime: stat.mtimeMs,
          size: 0,
          children: await this.readDir(childAbs, childRel),
        })
      } else if (entry.isFile()) {
        nodes.push({ kind: 'file', name: entry.name, path: childRel, mtime: stat.mtimeMs, size: stat.size })
      }
    }
    return nodes.sort(compareNodes)
  }

  async scan(area: LibraryArea, extensions?: string[]): Promise<LibraryEntry[]> {
    const allowed = new Set((extensions ?? [...TEXT_EXTENSIONS]).map((e) => e.toLowerCase()))
    const out: LibraryEntry[] = []
    const walk = async (node: LibraryNode): Promise<void> => {
      for (const child of node.children ?? []) {
        if (child.kind === 'folder') {
          await walk(child)
          continue
        }
        if (!allowed.has(extOf(child.name))) continue
        const text = child.size <= SCAN_MAX_BYTES ? await this.read(area, child.path) : ''
        const parsed = parseNote(text)
        out.push({
          path: child.path,
          name: child.name,
          mtime: child.mtime,
          title: stripExt(child.name),
          tags: parsed.tags,
          excerpt: excerptOf(parsed.body),
          text,
        })
      }
    }
    await walk(await this.tree(area))
    return out.sort((a, b) => b.mtime - a.mtime)
  }

  /** Imagem como data URL. Só extensões de imagem, até 15 MB. */
  async asset(area: LibraryArea, rel: string): Promise<string> {
    const ext = rel.split('.').pop()?.toLowerCase() ?? ''
    const mime = ASSET_MIME[ext]
    if (!mime) throw new Error('Só imagens podem ser mostradas na nota.')
    const abs = this.resolve(area, rel)
    const stat = await fs.stat(abs)
    if (stat.size > 15 * 1024 * 1024) throw new Error('Imagem grande demais para mostrar (mais de 15 MB).')
    return `data:${mime};base64,${(await fs.readFile(abs)).toString('base64')}`
  }

  /** Grava uma imagem (colada ou arrastada) dentro de `folder`, com nome único. Devolve o caminho. */
  async saveAsset(area: LibraryArea, folder: string, name: string, data: Uint8Array): Promise<string> {
    assertValidName(name)
    if (!ASSET_MIME[extOf(name)]) throw new LibraryError('Só imagens podem ser anexadas.')
    if (data.byteLength > 15 * 1024 * 1024) throw new LibraryError('Imagem grande demais (mais de 15 MB).')
    const dirAbs = this.resolve(area, folder)
    await fs.mkdir(dirAbs, { recursive: true })
    const unique = await uniqueName(dirAbs, name.trim())
    await fs.writeFile(path.join(dirAbs, unique), data)
    return joinRel(folder, unique)
  }

  async read(area: LibraryArea, rel: string): Promise<string> {
    return fs.readFile(this.resolve(area, rel), 'utf8')
  }

  /** Grava de forma atômica (arquivo temporário + rename) para não corromper em queda. */
  async write(area: LibraryArea, rel: string, content: string): Promise<void> {
    const abs = this.resolve(area, rel)
    await fs.mkdir(path.dirname(abs), { recursive: true })
    const tmp = `${abs}.${process.pid}.tmp`
    await fs.writeFile(tmp, content, 'utf8')
    await fs.rename(tmp, abs)
  }

  async create(
    area: LibraryArea,
    parent: string,
    name: string,
    kind: 'file' | 'folder',
    content = '',
  ): Promise<string> {
    assertValidName(name)
    const parentAbs = this.resolve(area, parent)
    await fs.mkdir(parentAbs, { recursive: true })
    const unique = await uniqueName(parentAbs, name.trim())
    const rel = joinRel(parent, unique)
    if (kind === 'folder') await fs.mkdir(this.resolve(area, rel))
    else await this.write(area, rel, content)
    return rel
  }

  async rename(area: LibraryArea, rel: string, newName: string): Promise<string> {
    assertValidName(newName)
    if (!rel) throw new LibraryError('A pasta raiz não pode ser renomeada.')
    const target = joinRel(parentOf(rel), newName.trim())
    if (target === rel) return rel
    const targetAbs = this.resolve(area, target)
    if (await exists(targetAbs)) throw new LibraryError(`Já existe "${newName}" nesta pasta.`)
    await fs.rename(this.resolve(area, rel), targetAbs)
    return target
  }

  async move(area: LibraryArea, rel: string, targetFolder: string): Promise<string> {
    if (!rel) throw new LibraryError('A pasta raiz não pode ser movida.')
    if (targetFolder === rel || targetFolder.startsWith(rel + '/')) {
      throw new LibraryError('Não dá para mover uma pasta para dentro dela mesma.')
    }
    if (parentOf(rel) === targetFolder) return rel
    const targetAbs = this.resolve(area, targetFolder)
    const name = await uniqueName(targetAbs, baseName(rel))
    const dest = joinRel(targetFolder, name)
    await fs.rename(this.resolve(area, rel), this.resolve(area, dest))
    return dest
  }

  /** Copia arquivos externos para dentro da área. Devolve os caminhos criados. */
  async importFiles(area: LibraryArea, targetFolder: string, sources: string[]): Promise<string[]> {
    const targetAbs = this.resolve(area, targetFolder)
    await fs.mkdir(targetAbs, { recursive: true })
    const created: string[] = []
    for (const src of sources) {
      const name = await uniqueName(targetAbs, path.basename(src))
      await fs.copyFile(src, path.join(targetAbs, name))
      created.push(joinRel(targetFolder, name))
    }
    return created
  }
}

function compareNodes(a: LibraryNode, b: LibraryNode): number {
  if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
  return a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' })
}

function assertValidName(name: string): void {
  const problem = validateName(name)
  if (problem) throw new LibraryError(problem)
}

async function exists(abs: string): Promise<boolean> {
  try {
    await fs.access(abs)
    return true
  } catch {
    return false
  }
}

/** "nota.md" -> "nota (2).md" se já existir. */
export async function uniqueName(dirAbs: string, name: string): Promise<string> {
  if (!(await exists(path.join(dirAbs, name)))) return name
  const ext = extOf(name)
  const stem = ext ? name.slice(0, -(ext.length + 1)) : name
  for (let i = 2; i < 1000; i++) {
    const candidate = ext ? `${stem} (${i}).${ext}` : `${stem} (${i})`
    if (!(await exists(path.join(dirAbs, candidate)))) return candidate
  }
  throw new LibraryError('Não foi possível gerar um nome livre.')
}
