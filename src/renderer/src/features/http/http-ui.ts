/** Peças pequenas da tela do HTTP, usadas pela tela e pelos painéis. */
import { type HttpResponse } from '@shared/http'
import { extOf } from '@shared/library'
import { type Json } from '@/lib/json-tools'

export const AREA = 'http'

/** Campo de texto sem largura: quem usa escolhe (`w-full`, `w-32`, `flex-1`). */
export const INPUT =
  'h-8 min-w-0 rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] outline-hidden focus:border-ink-faint'

export const METHOD_COLOR: Record<string, string> = {
  GET: 'text-ok',
  HEAD: 'text-ok',
  OPTIONS: 'text-ink-muted',
  POST: 'text-warn',
  PUT: 'text-hue',
  PATCH: 'text-hue',
  DELETE: 'text-danger',
}

export const isHttpFile = (path: string | null): boolean =>
  ['http', 'rest'].includes(extOf(path ?? '').toLowerCase())

export const formatBytes = (n: number): string =>
  n < 1024
    ? `${n} B`
    : n < 1024 * 1024
      ? `${(n / 1024).toFixed(1).replace('.', ',')} KB`
      : `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`

export function prettyBody(response: HttpResponse): {
  text: string
  language: string
  json: Json | undefined
} {
  const body = response.body
  const type = response.headers.find(([k]) => k.toLowerCase() === 'content-type')?.[1] ?? ''
  if (/json/i.test(type) || /^\s*[[{]/.test(body)) {
    try {
      const json = JSON.parse(body) as Json
      return { text: JSON.stringify(json, null, 2), language: 'json', json }
    } catch {
      // não é JSON válido: mostra como veio
    }
  }
  const language = /html/i.test(type) ? 'html' : /xml/i.test(type) ? 'xml' : 'text'
  return { text: body, language, json: undefined }
}
