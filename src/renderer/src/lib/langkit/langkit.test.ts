import { describe, expect, it } from 'vitest'
import { createLineDiff, detectLanguage, formatCode, highlightCode, langFromFilename } from './langkit'

describe('langkit', () => {
  it('detecta a linguagem pelo conteúdo e pela extensão', () => {
    expect(detectLanguage('{"a": 1}')).toBe('json')
    expect(detectLanguage('select * from pedidos where id = 1')).toBe('sql')
    // Um script que começa explicando em prosa e só depois tem o primeiro comando
    expect(
      detectLanguage(
        '-- Travas (a trava é nula); let it be\n\nSET NAMES utf8mb4;\nINSERT INTO a (b) VALUES (1);',
      ),
    ).toBe('sql')
    expect(detectLanguage('<?xml version="1.0"?><a/>')).toBe('xml')
    expect(langFromFilename('consulta.SQL')).toBe('sql')
  })

  it('formata SQL e escapa HTML no destaque', () => {
    expect(formatCode('sql', 'select a,b from t where x=1')).toMatch(/SELECT[\s\S]*FROM[\s\S]*WHERE/)
    expect(highlightCode('<b>', 'text')).toBe('&lt;b&gt;')
  })

  it('compara linhas e conta diferenças', () => {
    const diff = createLineDiff('a\nb\nc', 'a\nB\nc\nd', 'text')
    expect(diff.identical).toBe(false)
    expect(diff.stats.added + diff.stats.changed).toBeGreaterThan(0)
    expect(createLineDiff('x', 'x', 'text').identical).toBe(true)
  })
})

describe('cores e comparação não viram HTML de verdade', () => {
  const evil = `<img src=x onerror=alert(1)> "</span><script>alert(2)</script>" '<b onclick=x>' <!-- --> \`<svg onload=y>\``
  it.each([
    'sql',
    'json',
    'javascript',
    'typescript',
    'html',
    'xml',
    'css',
    'yaml',
    'markdown',
    'shell',
    'http',
    'text',
    'mermaid',
    'qualquer',
  ])('highlightCode(%s) escapa tudo', (lang) => {
    const out = highlightCode(evil, lang)
    expect(out).not.toMatch(/<(img|script|b|svg)\b/i)
  })
  it('comparação escapa as duas colunas', () => {
    const out = createLineDiff(`a\n${evil}`, `a\n${evil}x`, 'html').html(Infinity)
    expect(out).not.toMatch(/<(img|script|svg)\b/i)
  })
})
