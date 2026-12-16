import { describe, expect, it } from 'vitest'
import { redactDeep, redactSecrets } from './redact'

const hidden = (text: string): string => redactSecrets(text).text

describe('ocultar credenciais antes de mandar ao modelo', () => {
  it.each([
    ['OPENROUTER_API_KEY=sk-or-v1-0123456789abcdef0123456789abcdef', 'sk-or-v1'],
    ['chave: sk-ant-api03-ABCDEFGHIJKLMNOPQRSTUV', 'sk-ant-api03'],
    ['aws AKIAIOSFODNN7EXAMPLE ok', 'AKIAIOSFODNN7EXAMPLE'],
    ['git clone https://ghp_abcdefghijklmnopqrstuvwxyz0123456789@github.com/x/y', 'ghp_abcdef'],
    ['Authorization: Bearer abcdef0123456789abcdef0123456789', 'abcdef0123456789'],
    ['DATABASE_URL=postgres://admin:S3nh4Forte!@db.interno:5432/app', 'S3nh4Forte'],
    ['senha: minhaSenha123', 'minhaSenha123'],
    ['"client_secret": "a1b2c3d4e5f6"', 'a1b2c3d4e5f6'],
    ["DB_PASSWORD='p@ss com espaco'", 'p@ss com espaco'],
    ['token do strapi = 9f8e7d6c5b4a3f2e1d0c', '9f8e7d6c5b4a3f2e1d0c'],
    ['jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV', 'eyJhbGci'],
    ['-----BEGIN RSA PRIVATE KEY-----\nMIIEow\nabc\n-----END RSA PRIVATE KEY-----', 'MIIEow'],
  ])('oculta: %s', (text, secret) => {
    const result = redactSecrets(text)
    expect(result.text).not.toContain(secret)
    expect(result.text).toContain('[OCULTADO')
    expect(result.count).toBeGreaterThan(0)
  })

  it('mantém o nome do campo e o resto do texto', () => {
    expect(hidden('DB_HOST=localhost\nDB_PASSWORD=abc12345\nDB_PORT=5432')).toBe(
      'DB_HOST=localhost\nDB_PASSWORD=[OCULTADO: valor de credencial]\nDB_PORT=5432',
    )
    expect(hidden('postgres://admin:segredo1@db:5432/app')).toBe(
      'postgres://admin:[OCULTADO: senha na URL]@db:5432/app',
    )
  })

  it('não mexe em texto comum nem em valores de exemplo', () => {
    for (const text of [
      'Valor glosado no demonstrativo e guia pj',
      'password: ${DB_PASSWORD}',
      'apiKey: process.env.API_KEY',
      'token: <seu token aqui>',
      'const hasToken = true',
      'Portal cooperado: guia automática',
    ]) {
      expect(redactSecrets(text)).toEqual({ text, count: 0 })
    }
  })

  it('percorre objetos e conta', () => {
    const { value, count } = redactDeep({
      content: 'senha=abc12345',
      hits: [{ text: 'token: zzzz9999' }],
      bytes: 10,
    })
    expect(count).toBe(2)
    expect(JSON.stringify(value)).not.toMatch(/abc12345|zzzz9999/)
    expect(value.bytes).toBe(10)
  })
})
