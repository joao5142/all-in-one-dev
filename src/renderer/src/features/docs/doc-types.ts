import { DOC_TYPES, type DocCategory, type DocTypeMeta } from '@shared/doc-types'
import { CUSTOM_PREFIX, TEMPLATES_FOLDER } from '@shared/docs'
import { api } from '@/lib/api'

/** Guia e modelo de um tipo (o texto que o Tech Lead Docs mostrava no "Guia de documentos"). */
export interface DocGuide {
  description: string
  tagline: string
  reference: string
  whatIs: string
  whenToUse: string[]
  whenNotToUse: string[]
  keySections: string[]
  tip: string
  template: string
}

export interface DocTypeInfo extends DocTypeMeta {
  /** Modelo do usuário (arquivo em Docs/Modelos). */
  custom?: boolean
}

const AREA = 'docs'
const CUSTOM_COLORS = { bg: '#dcfce7', text: '#14532d', accent: '#10b981' }
const FREE: DocTypeInfo = {
  id: '',
  label: 'DOC',
  name: 'Documento em branco',
  category: 'project',
  bg: '#f1f5f9',
  text: '#334155',
  accent: '#94a3b8',
}
export const BLANK_TEMPLATE = '# {{title}}\n\n'

let guides: Promise<Record<string, DocGuide>> | null = null
/** O arquivo dos modelos é grande: só é carregado quando alguém precisa dele. */
export function loadGuides(): Promise<Record<string, DocGuide>> {
  guides ??= import('./data/doc-guide.json').then((m) => m.default as Record<string, DocGuide>)
  return guides
}

export const customName = (type: string): string => type.slice(CUSTOM_PREFIX.length)
export const isCustom = (type: string): boolean => type.startsWith(CUSTOM_PREFIX)

/** Sigla de um modelo do usuário: as iniciais, ou o começo do nome. */
function customLabel(name: string): string {
  const words = name.split(/[\s_-]+/).filter(Boolean)
  const initials = words.map((w) => w[0]).join('')
  return (words.length >= 2 ? initials : name.replace(/\s+/g, '')).slice(0, 5).toUpperCase()
}

export function customType(name: string): DocTypeInfo {
  return {
    id: CUSTOM_PREFIX + name,
    label: customLabel(name),
    name,
    category: 'custom' as DocCategory,
    custom: true,
    ...CUSTOM_COLORS,
  }
}

/** Dados de exibição de um tipo (selo, nome, cores), mesmo que o tipo não exista mais. */
export function typeInfo(type: string): DocTypeInfo {
  if (!type) return FREE
  if (isCustom(type)) return customType(customName(type))
  return DOC_TYPES.find((t) => t.id === type) ?? { ...FREE, id: type, label: type.slice(0, 6), name: type }
}

/** Modelo do tipo: dos tipos do app, ou o arquivo em Docs/Modelos. `null` se não houver. */
export async function templateFor(type: string): Promise<string | null> {
  if (!type) return null
  if (isCustom(type)) {
    try {
      return await api.library.read(AREA, `${TEMPLATES_FOLDER}/${customName(type)}.md`)
    } catch {
      return null
    }
  }
  return (await loadGuides())[type]?.template ?? null
}

export { DOC_TYPES }
