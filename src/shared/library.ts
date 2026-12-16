/**
 * Biblioteca: pastas reais em disco onde cada ferramenta salva seus arquivos.
 * Cada ferramenta tem uma "área" (uma pasta raiz) e dentro dela o usuário cria
 * quantas subpastas quiser.
 *
 * Caminhos trocados entre processos são SEMPRE relativos à área e usam "/".
 * O processo principal é o único que converte para caminho absoluto.
 */

export const LIBRARY_AREAS = ['notas', 'codigo', 'diagramas', 'xml', 'wiki', 'docs', 'http', 'sql'] as const
export type LibraryArea = (typeof LIBRARY_AREAS)[number]

/** Nome da pasta de cada área dentro da raiz da biblioteca. */
export const AREA_FOLDER: Record<LibraryArea, string> = {
  notas: 'Notas',
  codigo: 'Codigo',
  diagramas: 'Diagramas',
  xml: 'XML',
  wiki: 'Wiki',
  docs: 'Docs',
  http: 'HTTP',
  sql: 'SQL',
}

/** Imagens que a Wiki (e as notas) podem mostrar embutidas. */
export const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'jfif', 'bmp', 'avif'] as const

/** Pasta oculta dentro da biblioteca com os dados do app (tarefas, snippets, configuração). */
export const DATA_DIR = '.devsuite'

/**
 * Chaves de dados que ficam DENTRO da biblioteca (e entram no backup).
 * As demais (estado de tela, recentes) ficam na pasta de dados do app.
 */
export const LIBRARY_DATA_KEYS = [
  'tasks',
  'snippets',
  'forest',
  'focus-settings',
  'config',
  'accesses',
  'http-environments',
  'brand',
] as const

export type NodeKind = 'folder' | 'file'

export interface LibraryNode {
  kind: NodeKind
  /** Nome exibido (com extensão para arquivos). */
  name: string
  /** Caminho relativo à área, com "/". A raiz da área é "". */
  path: string
  /** Data de modificação (ms). */
  mtime: number
  size: number
  children?: LibraryNode[]
}

/** Resumo de um arquivo de texto, usado pela lista de notas e pela busca. */
export interface LibraryEntry {
  path: string
  name: string
  mtime: number
  title: string
  tags: string[]
  excerpt: string
  /** Texto completo (só arquivos pequenos), para busca local. */
  text: string
}

export interface OpenedFile {
  path: string
  name: string
  content: string
}

export function isLibraryArea(value: unknown): value is LibraryArea {
  return typeof value === 'string' && (LIBRARY_AREAS as readonly string[]).includes(value)
}

/** Junta segmentos de caminho relativo ("a/b" + "c.md" -> "a/b/c.md"). */
export function joinRel(...parts: string[]): string {
  return parts
    .flatMap((p) => p.split('/'))
    .filter((p) => p.length > 0)
    .join('/')
}

export function parentOf(relPath: string): string {
  const i = relPath.lastIndexOf('/')
  return i < 0 ? '' : relPath.slice(0, i)
}

export function baseName(relPath: string): string {
  const i = relPath.lastIndexOf('/')
  return i < 0 ? relPath : relPath.slice(i + 1)
}

export function extOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i <= 0 ? '' : name.slice(i + 1).toLowerCase()
}

export function stripExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i <= 0 ? name : name.slice(0, i)
}

/** Caracteres proibidos em nomes de arquivo no Windows (e barras em geral). */
const INVALID_NAME = /[<>:"/\\|?*]/

export function validateName(name: string): string | null {
  const trimmed = name.trim()
  if (!trimmed) return 'Informe um nome.'
  if (trimmed === '.' || trimmed === '..') return 'Nome inválido.'
  if (INVALID_NAME.test(trimmed)) return 'O nome não pode ter < > : " / \\ | ? *'
  if (trimmed.endsWith('.') || trimmed.endsWith(' ')) return 'O nome não pode terminar com ponto ou espaço.'
  return null
}
