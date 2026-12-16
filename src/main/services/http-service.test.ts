import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { HttpEnvironment, HttpSendInput } from '../../shared/http'
import { maskSecrets, prepareRequest, sendHttp } from './http-service'

const SECRETS: Record<string, string> = {
  ACME_TOKEN: 'tok-super-secreto-123',
  OPENROUTER_API_KEY: 'sk-or-xyz',
}
const read = (name: string) => SECRETS[name]
const env = (patch: Partial<HttpEnvironment> = {}): HttpEnvironment => ({
  id: 'e',
  name: 'Hml',
  production: false,
  vars: { baseUrl: 'https://api-hml.cliente.test', token: 'env:ACME_TOKEN' },
  ...patch,
})
const input = (patch: Partial<HttpSendInput['request']> = {}, environment = env()): HttpSendInput => ({
  request: {
    method: 'GET',
    url: '{{baseUrl}}/v1/guias',
    headers: [['Authorization', 'Bearer {{token}}']],
    body: '',
    ...patch,
  },
  environment,
})

describe('preparar a requisição', () => {
  it('troca variáveis e segredos, sem avisos quando o destino é do ambiente', () => {
    const r = prepareRequest(input(), read)
    expect(r.url).toBe('https://api-hml.cliente.test/v1/guias')
    expect(r.headers).toEqual([['Authorization', 'Bearer tok-super-secreto-123']])
    expect(r.reasons).toEqual([])
  })

  it('avisa quando o segredo iria para outro endereço ou sem https', () => {
    expect(prepareRequest(input({ url: 'https://outro.test/x' }), read).reasons[0]).toMatch(
      /outro\.test.*não é um endereço/,
    )
    expect(() => prepareRequest(input({ url: 'http://api-hml.cliente.test/x' }), read)).toThrow(/só https/)
    expect(() => prepareRequest(input({ url: 'http://10.0.0.5:8080/x' }), read)).toThrow(/só https/)
    expect(() => prepareRequest(input({ url: 'ftp://x.test/a' }), read)).toThrow(/Só http e https/)
    expect(
      prepareRequest(
        input(
          { url: 'http://localhost:3000/x' },
          env({ vars: { token: 'env:ACME_TOKEN', u: 'http://localhost:3000' } }),
        ),
        read,
      ).reasons,
    ).toEqual([])
  })

  it('produção pede confirmação só para o que altera dados', () => {
    const prod = env({ production: true })
    expect(prepareRequest(input({}, prod), read).reasons).toEqual([])
    expect(prepareRequest(input({ method: 'DELETE' }, prod), read).reasons[0]).toMatch(/PRODUÇÃO/)
  })

  it('recusa a chave do app, variável sem valor, segredo ausente e endereço ruim', () => {
    expect(() =>
      prepareRequest(
        input({}, env({ vars: { baseUrl: 'https://a.test', token: 'env:OPENROUTER_API_KEY' } })),
        read,
      ),
    ).toThrow(/próprio app/)
    expect(() => prepareRequest(input({ url: '{{nada}}/x' }), read)).toThrow(/\{\{nada\}\}/)
    expect(() =>
      prepareRequest(input({}, env({ vars: { baseUrl: 'https://a.test', token: 'env:NAO_EXISTE' } })), read),
    ).toThrow(/\.env/)
    expect(() => prepareRequest(input({ url: 'file:///etc/passwd' }), read)).toThrow(/http/)
    expect(() => prepareRequest(input({ headers: [['X', 'a\r\nB: c']] }), read)).toThrow(/Cabeçalho/)
  })

  it('esconde o segredo em textos que voltam', () => {
    expect(maskSecrets('eco: tok-super-secreto-123!', ['tok-super-secreto-123'])).toBe('eco: •••!')
  })
})

describe('enviar', () => {
  let server: http.Server
  let base: string
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      if (req.url === '/redir') return void res.writeHead(302, { location: 'https://outro.test/' }).end()
      let body = ''
      req.on('data', (c) => (body += c))
      req.on('end', () => {
        res.writeHead(201, { 'content-type': 'application/json', 'x-eco': String(req.headers.authorization) })
        res.end(JSON.stringify({ method: req.method, auth: req.headers.authorization, body }))
      })
    })
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => server.close())

  it('envia com o segredo e devolve a resposta sem ele', async () => {
    const e = env({ vars: { baseUrl: base, token: 'env:ACME_TOKEN' } })
    const r = await sendHttp(input({ method: 'POST', body: '{"a":1}' }, e), read)
    if (r.kind !== 'response') throw new Error('esperava resposta')
    expect(r.response.status).toBe(201)
    const echoed = JSON.parse(r.response.body) as { method: string; auth: string; body: string }
    expect(echoed).toEqual({ method: 'POST', auth: 'Bearer •••', body: '{"a":1}' })
    expect(JSON.stringify(r.response)).not.toContain('tok-super-secreto-123')
  })

  it('pede confirmação antes e só envia depois dela', async () => {
    const prod = env({ production: true, vars: { baseUrl: base, token: 'env:ACME_TOKEN' } })
    const first = await sendHttp(input({ method: 'DELETE' }, prod), read)
    expect(first.kind).toBe('confirm')
    const second = await sendHttp({ ...input({ method: 'DELETE' }, prod), confirmed: true }, read)
    expect(second.kind).toBe('response')
  })

  it('não segue redirecionamento e explica conexão recusada', async () => {
    const e = env({ vars: { baseUrl: base } })
    const r = await sendHttp(input({ url: '{{baseUrl}}/redir', headers: [] }, e), read)
    expect(r.kind === 'response' && r.response.status).toBe(302)
    const gone = http.createServer()
    await new Promise<void>((r) => gone.listen(0, '127.0.0.1', r))
    const port = (gone.address() as AddressInfo).port
    await new Promise((r) => gone.close(r))
    await expect(
      sendHttp(input({ url: `http://127.0.0.1:${port}/x`, headers: [] }, e), read),
    ).rejects.toThrow(/recusada/)
  })
})
