import { describe, expect, it } from 'vitest'
import { parseHttpFile } from './http'
import { importRequests, shellWords, toHttpFile } from './http-import'

describe('importar cURL', () => {
  it('lê método, cabeçalhos, corpo e tira os segredos', () => {
    const r = importRequests(`curl -X POST 'https://api.exemplo.com/v1/itens?api_key=abc123&page=2' \\
  -H 'Authorization: Bearer eyJhbGciOi.secreto' \\
  -H "Content-Type: application/json" \\
  --data-raw '{"nome":"teste","password":"hunter2"}'`)
    expect(r.kind).toBe('curl')
    const [req] = r.requests
    expect(req.method).toBe('POST')
    expect(req.url).toBe('https://api.exemplo.com/v1/itens?api_key={{api_key}}&page=2')
    expect(req.headers).toContainEqual(['Authorization', 'Bearer {{token}}'])
    expect(req.body).toContain('"password": "{{password}}"')
    expect(JSON.stringify(r)).not.toMatch(/abc123|eyJhbGciOi|hunter2/)
    expect(r.removedSecrets.sort()).toEqual(['Authorization', 'api_key', 'password'])
    expect(r.variables).toEqual(['api_key', 'password', 'token'])
  })

  it('-u nunca guarda a senha, --json põe os cabeçalhos, -G manda os dados na URL', () => {
    const a = importRequests('curl -u joao:senha123 https://x.com/a').requests[0]
    expect(a.headers).toEqual([['Authorization', 'Basic {{basicAuth}}']])
    expect(JSON.stringify(a)).not.toContain('senha123')
    const b = importRequests(`curl --json '{"a":1}' x.com/b`).requests[0]
    expect(b).toMatchObject({ method: 'POST', url: 'https://x.com/b', body: '{"a":1}' })
    expect(b.headers).toContainEqual(['Content-Type', 'application/json'])
    const c = importRequests('curl -G https://x.com/c -d q=1 -d n=2').requests[0]
    expect(c).toMatchObject({ method: 'GET', url: 'https://x.com/c?q=1&n=2', body: '' })
  })

  it('palavras do shell com aspas e escapes', () => {
    expect(shellWords(`curl "a b" 'c "d"' e\\ f $'g\\nh'`)).toEqual(['curl', 'a b', 'c "d"', 'e f', 'g\nh'])
  })
})

describe('importar OpenAPI', () => {
  const yaml = `
openapi: 3.0.3
info: { title: Loja API }
servers: [{ url: https://api.loja.com/v2 }]
security: [{ bearer: [] }]
components:
  securitySchemes:
    bearer: { type: http, scheme: bearer }
  schemas:
    Item:
      type: object
      properties:
        nome: { type: string, example: Caneca }
        preco: { type: number }
        filho: { $ref: '#/components/schemas/Item' }
paths:
  /itens/{id}:
    get:
      summary: Busca um item
      parameters:
        - { name: id, in: path, required: true }
        - { name: expand, in: query, required: true }
  /itens:
    post:
      operationId: criarItem
      requestBody:
        content:
          application/json:
            schema: { $ref: '#/components/schemas/Item' }
`
  it('vira uma requisição por operação, com {{baseUrl}}, parâmetros e corpo de exemplo', () => {
    const r = importRequests(yaml)
    expect(r).toMatchObject({ kind: 'openapi', title: 'Loja API', baseUrl: 'https://api.loja.com/v2' })
    expect(r.requests[0]).toMatchObject({
      name: 'Busca um item',
      method: 'GET',
      url: '{{baseUrl}}/itens/{{id}}?expand={{expand}}',
    })
    expect(r.requests[0].headers).toContainEqual(['Authorization', 'Bearer {{token}}'])
    const post = r.requests[1]
    expect(post.name).toBe('criarItem')
    expect(JSON.parse(post.body)).toMatchObject({ nome: 'Caneca', preco: 0 })
    expect(r.variables).toEqual(['baseUrl', 'expand', 'id', 'token'])
  })

  it('YAML com tipos perigosos não executa nada', () => {
    expect(() => importRequests('openapi: 3.0.0\nx: !!js/function "function(){}"')).toThrow(
      /Não consegui ler/,
    )
  })
})

describe('importar Postman', () => {
  it('pastas, auth da coleção (sem o token) e corpo urlencoded', () => {
    const col = {
      info: {
        name: 'Minha coleção',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      auth: { type: 'bearer', bearer: [{ key: 'token', value: 'tok-de-verdade' }] },
      item: [
        {
          name: 'Usuários',
          item: [
            { name: 'Listar', request: { method: 'GET', url: { raw: '{{baseUrl}}/users' } } },
            {
              name: 'Login',
              request: {
                method: 'POST',
                url: '{{baseUrl}}/login',
                header: [{ key: 'X-Debug', value: '1', disabled: true }],
                body: { mode: 'urlencoded', urlencoded: [{ key: 'user', value: 'ana' }] },
              },
            },
          ],
        },
      ],
    }
    const r = importRequests(JSON.stringify(col))
    expect(r.kind).toBe('postman')
    expect(r.requests.map((x) => x.name)).toEqual(['Usuários / Listar', 'Usuários / Login'])
    expect(r.requests[1]).toMatchObject({ method: 'POST', body: 'user=ana' })
    expect(r.requests[1].headers).not.toContainEqual(['X-Debug', '1'])
    expect(r.requests[0].headers).toContainEqual(['Authorization', 'Bearer {{token}}'])
    expect(JSON.stringify(r)).not.toContain('tok-de-verdade')
  })
})

it('o .http gerado volta a ser lido igual', () => {
  const r = importRequests("curl -X PUT https://x.com/a -H 'Accept: application/json' -d '{\"a\":1}'")
  const again = parseHttpFile(toHttpFile(r))
  expect(again).toHaveLength(1)
  expect(again[0]).toMatchObject({ method: 'PUT', url: 'https://x.com/a', body: '{"a":1}' })
  expect(again[0].headers).toEqual([['Accept', 'application/json']])
})

it('mensagem clara quando não reconhece', () => {
  expect(() => importRequests('{"a":1}')).toThrow(/Formato não reconhecido/)
  expect(() => importRequests('')).toThrow(/Cole um cURL/)
})
