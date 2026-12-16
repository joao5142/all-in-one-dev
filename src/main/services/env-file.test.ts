import { describe, expect, it } from 'vitest'
import { parseEnv } from './env-file'

describe('parseEnv', () => {
  it('lê chaves com aspas, export e comentários', () => {
    expect(
      parseEnv(
        [
          '# comentário',
          'OPENROUTER_API_KEY=sk-or-abc',
          'export A="com espaço"',
          "B='x' ",
          'C=valor # nota',
          'VAZIA=',
          'lixo',
        ].join('\n'),
      ),
    ).toEqual({ OPENROUTER_API_KEY: 'sk-or-abc', A: 'com espaço', B: 'x', C: 'valor' })
  })
})
