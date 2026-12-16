import { describe, expect, it } from 'vitest'
import { canBeWindowIcon, isLogoDataUrl, normalizeBrand, splitBrand } from './brand'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const SVG = 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='

describe('logo do app', () => {
  it('confere o que vem do disco', () => {
    expect(normalizeBrand(null)).toEqual({
      mode: 'report',
      text: '',
      image: null,
      caption: '',
      useAsIcon: false,
    })
    expect(normalizeBrand({ mode: 'image', image: 'https://x.test/a.png' }).mode).toBe('report')
    expect(normalizeBrand({ mode: 'image', image: SVG, useAsIcon: true })).toMatchObject({
      mode: 'image',
      useAsIcon: false,
    })
    expect(normalizeBrand({ mode: 'image', image: PNG, useAsIcon: true }).useAsIcon).toBe(true)
    expect(normalizeBrand({ mode: 'text', text: 'x'.repeat(90) }).text).toHaveLength(40)
  })
  it('só imagens em data URL, PNG/JPG como ícone e destaque depois do ponto', () => {
    expect(isLogoDataUrl('data:text/html;base64,PGI+')).toBe(false)
    expect(isLogoDataUrl(PNG)).toBe(true)
    expect(canBeWindowIcon(SVG)).toBe(false)
    expect(splitBrand('joao.dev')).toEqual(['joao', '.dev'])
    expect(splitBrand('All in One Dev')).toEqual(['All in One Dev', ''])
  })
})
