/** Logo do app (menu lateral e, se o usuário quiser, ícone da janela e da bandeja). */

export type BrandMode = 'report' | 'text' | 'image'

export interface BrandSettings {
  /** report: a marca do relatório das Horas; text: um texto; image: uma imagem. */
  mode: BrandMode
  text: string
  /** data:image/…;base64 (PNG, JPG, WEBP ou SVG). */
  image: string | null
  /** Texto opcional ao lado da imagem. */
  caption: string
  /** Usar a imagem como ícone da janela e da bandeja (só PNG ou JPG). */
  useAsIcon: boolean
}

export const APP_NAME = 'All in One Dev'
export const DEFAULT_BRAND: BrandSettings = {
  mode: 'report',
  text: '',
  image: null,
  caption: '',
  useAsIcon: false,
}

/** Tamanho máximo da imagem (o arquivo vai junto com os dados da biblioteca e entra no backup). */
export const MAX_LOGO_BYTES = 300 * 1024
const IMAGE_URL = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/

export const isLogoDataUrl = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= Math.ceil((MAX_LOGO_BYTES * 4) / 3) + 64 && IMAGE_URL.test(v)

/** Só PNG e JPG viram ícone de janela (o sistema não desenha SVG nem WEBP ali). */
export const canBeWindowIcon = (dataUrl: string | null): boolean =>
  !!dataUrl && /^data:image\/(png|jpeg);base64,/.test(dataUrl)

export function normalizeBrand(raw: unknown): BrandSettings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const image = isLogoDataUrl(r.image) ? r.image : null
  const mode: BrandMode =
    r.mode === 'text' || (r.mode === 'image' && image) ? (r.mode as BrandMode) : 'report'
  return {
    mode,
    text: typeof r.text === 'string' ? r.text.slice(0, 40) : '',
    image,
    caption: typeof r.caption === 'string' ? r.caption.slice(0, 40) : '',
    useAsIcon: r.useAsIcon === true && canBeWindowIcon(image),
  }
}

/** "joao.dev" → ["joao", ".dev"]: o que vem depois do último ponto ganha a cor de destaque. */
export function splitBrand(text: string): [string, string] {
  const dot = text.lastIndexOf('.')
  return dot > 0 ? [text.slice(0, dot), text.slice(dot)] : [text, '']
}
