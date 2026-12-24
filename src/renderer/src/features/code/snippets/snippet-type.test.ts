// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import builtins from '@shared/snippets.json'
import { categoriesOf, snippetHtml, snippetType } from './snippet-type'

const of = (code: string, category = 'custom') => Object.values(snippetType({ code, category })).join('/')

describe('snippetType', () => {
  it('sai do código, seja qual for a categoria', () => {
    expect(of('gh auth login')).toBe('git/shell')
    expect(of('# sobe tudo\nsudo docker compose up -d')).toBe('docker/shell')
    expect(of('EXPLAIN SELECT 1', 'coopanest')).toBe('sql/sql')
    expect(of('psql -h localhost -f dump.sql', 'banco')).toBe('sql/shell')
    expect(of('SOURCE "arn:x"\nfields @timestamp', 'coopanest')).toBe('aws/logs')
    expect(of('aws ssm start-session --target i-1', 'linux')).toBe('aws/shell')
    expect(of('Get-NetFirewallProfile', 'windows')).toBe('shell/shell')
    expect(of('df -h', 'linux')).toBe('shell/shell')
    expect(of('claude mcp add x', 'ia')).toBe('shell/shell')
    expect(of('Ctrl + D')).toBe('keys/keys')
    expect(of('display: flex;\ngap: 8px;')).toBe('css/css')
    expect(of('{ "a": 1 }')).toBe('code/json')
  })
  it('os embutidos ficam no tipo da categoria deles', () => {
    const same: Record<string, string> = { vscode: 'keys' }
    for (const s of builtins) expect(snippetType(s).type, s.title).toBe(same[s.category] ?? s.category)
  })
  it('separa categorias', () => expect(categoriesOf({ category: 'sql, Coopanest' })).toEqual(['sql', 'coopanest'])) // prettier-ignore
})

describe('snippetHtml', () => {
  const fills = (code: string, lang = 'shell') =>
    [...snippetHtml(code, lang).matchAll(/tok-fill">(.*?)<\/span>/g)].map((m) => m[1])
  it('marca só o que é para trocar', () => {
    expect(fills('docker exec -it <container> sh')).toEqual(['&lt;container&gt;'])
    expect(fills('gh secret set NOME_SECRET -b "valor"')).toEqual(['NOME_SECRET', '"valor"'])
    expect(fills('git branch -m novo-nome')).toEqual(['novo-nome'])
    expect(fills('gh variable set LOG_LEVEL -e develop\ncat < a.txt > b.txt')).toEqual([])
  })
  it('o texto continua escapado e inteiro', () => {
    for (const code of ['echo "<img src=x onerror=alert(1)>" && <b>oi</b>', '<script>alert(1)</script>']) {
      for (const lang of ['shell', 'sql', 'logs', 'regex', 'keys', 'css']) {
        const html = snippetHtml(code, lang)
        expect(html.replace(/<span class="[\w-]+">|<\/span>/g, '')).not.toMatch(/[<>]/)
        const el = document.createElement('pre')
        el.innerHTML = html
        expect(el.textContent).toBe(code)
      }
    }
  })
})
