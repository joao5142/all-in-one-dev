import { describe, expect, it } from 'vitest'
import {
  HTTP_TEMPLATE,
  applyVariables,
  environmentHosts,
  normalizeEnvironments,
  parseHttpFile,
  previewText,
  requestAtLine,
  secretName,
  toCurl,
  variablesIn,
  type HttpEnvironment,
} from './http'

const ENV: HttpEnvironment = {
  id: 'hml',
  name: 'Acme · homologação',
  production: false,
  vars: { baseUrl: 'https://api-hml.acme.local', cooperado: '1043', token: 'env:ACME_HML_TOKEN' },
}

describe('arquivo .http', () => {
  it('separa as requisições com título, cabeçalhos e corpo', () => {
    const r = parseHttpFile(HTTP_TEMPLATE)
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({
      name: 'Exemplo: troque pelo seu endpoint',
      method: 'GET',
      url: '{{baseUrl}}/health',
      body: '',
    })
    expect(r[1]).toMatchObject({ method: 'POST', url: '{{baseUrl}}/v1/itens' })
    expect(r[1].headers).toEqual([
      ['Authorization', 'Bearer {{token}}'],
      ['Content-Type', 'application/json'],
    ])
    expect(JSON.parse(r[1].body)).toEqual({ nome: 'teste' })
  })

  it('aceita linha só com o endereço (GET), @name e ignora blocos vazios ou inválidos', () => {
    const r = parseHttpFile(
      '# @name saude\nhttps://x.test/a HTTP/1.1\n\n###\n\n### lixo\nFAZER https://x\n### outro\ndelete https://x.test/b',
    )
    expect(r.map((x) => [x.name, x.method, x.url])).toEqual([
      ['saude', 'GET', 'https://x.test/a'],
      ['outro', 'DELETE', 'https://x.test/b'],
    ])
    expect(r[1].line).toBe(8)
    expect(r[1].from).toBe(7)
    expect([0, 3, 7, 8, 99].map((l) => requestAtLine(r, l))).toEqual([0, 0, 1, 1, 1])
    expect(requestAtLine([], 3)).toBe(-1)
  })
})

describe('variáveis e segredos', () => {
  it('resolve as comuns e esconde os segredos na tela', () => {
    expect(secretName('env:ACME_HML_TOKEN')).toBe('ACME_HML_TOKEN')
    expect(secretName('env: x y')).toBeNull()
    expect(variablesIn('{{a}} {{ b }} {{a}}')).toEqual(['a', 'b'])
    expect(applyVariables('{{a}}-{{x}}', (n) => (n === 'a' ? '1' : undefined))).toBe('1-{{x}}')
    expect(previewText('{{baseUrl}}/c/{{cooperado}} {{token}} {{nada}}', ENV)).toBe(
      'https://api-hml.acme.local/c/1043 •••(ACME_HML_TOKEN) {{nada}}',
    )
  })

  it('curl nunca leva o valor do segredo', () => {
    const curl = toCurl(
      {
        method: 'POST',
        url: '{{baseUrl}}/v1/guias',
        headers: [['Authorization', 'Bearer {{token}}']],
        body: `{"a":"it's"}`,
      },
      ENV,
    )
    expect(curl).toContain(`curl -X POST 'https://api-hml.acme.local/v1/guias'`)
    expect(curl).toContain('-H "Authorization: Bearer $ACME_HML_TOKEN"')
    expect(curl).toContain(`--data-raw '{"a":"it'\\''s"}'`)
  })

  it('endereços do ambiente e normalização', () => {
    expect(environmentHosts(ENV)).toEqual(['api-hml.acme.local'])
    const list = normalizeEnvironments([
      ENV,
      { name: '' },
      { name: 'x', vars: { 'a b': '1', ok: 2, c: 'v' }, production: 'sim' },
    ])
    expect(list).toHaveLength(2)
    expect(list[1]).toEqual({ id: 'x', name: 'x', production: false, vars: { c: 'v' } })
  })
})
