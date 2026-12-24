import { describe, expect, it } from 'vitest'
import { backlinkSnippet, outlineOf, prepareWikiMarkdown, resolveWikiTarget } from './wiki-markdown'

const FILES = [
  'programmer/Images/Pasted image 1.png',
  'programmer/Programação/Mobile/React Native/6-IOS.md',
  'programmer/Programação/Mobile/React Native/8-REVENUE.md',
  'programmer/Programação/Backend/6-IOS.md',
  'others/Outros/Receitas.md',
  'others/Images/Pasted image 1.png',
]

describe('Wiki: Markdown do Obsidian', () => {
  it('converte imagens embutidas, links e marcações, sem mexer em código', () => {
    const { markdown, mermaid } = prepareWikiMarkdown(
      [
        '---',
        'tags: [mobile]',
        '---',
        '![[Pasted image 1.png|300]]',
        'Ver [[6-IOS]] e [[8-REVENUE#Android app|o Android]] ==importante==',
        '`[[não é link]]`',
        '> [!warning] Cuidado',
        '> texto',
        '```mermaid',
        'flowchart LR',
        '  A --> B',
        '```',
        '```js',
        'const a = "[[nada]]"',
        '```',
      ].join('\n'),
    )
    expect(markdown).not.toContain('tags:')
    expect(markdown).toContain(
      '<img data-wiki-src="Pasted image 1.png" alt="Pasted image 1.png" width="300">',
    )
    expect(markdown).toContain('<a href="#" class="wiki-link" data-wiki-link="6-IOS">6-IOS</a>')
    expect(markdown).toContain('data-wiki-link="8-REVENUE" data-wiki-heading="Android app">o Android</a>')
    expect(markdown).toContain('<mark>importante</mark>')
    expect(markdown).toContain('`[[não é link]]`')
    expect(markdown).toContain('> <strong class="callout-title" data-callout="warn">Cuidado</strong>')
    expect(markdown).toContain('<div class="wiki-mermaid" data-index="0"></div>')
    expect(markdown).toContain('const a = "[[nada]]"')
    expect(mermaid).toEqual(['flowchart LR\n  A --> B\n'])
  })

  it('acha o arquivo como o Obsidian: mesma pasta, mesmo cofre, depois pelo nome', () => {
    const from = 'programmer/Programação/Mobile/React Native/8-REVENUE.md'
    expect(resolveWikiTarget('6-IOS', from, FILES)).toBe(
      'programmer/Programação/Mobile/React Native/6-IOS.md',
    )
    expect(resolveWikiTarget('Pasted image 1.png', from, FILES)).toBe('programmer/Images/Pasted image 1.png')
    expect(resolveWikiTarget('Pasted image 1.png', 'others/Outros/Receitas.md', FILES)).toBe(
      'others/Images/Pasted image 1.png',
    )
    expect(resolveWikiTarget('../../../Images/Pasted%20image%201.png', from, FILES)).toBe(
      'programmer/Images/Pasted image 1.png',
    )
    expect(resolveWikiTarget('Backend/6-IOS', from, FILES)).toBe('programmer/Programação/Backend/6-IOS.md')
    expect(resolveWikiTarget('Não existe', from, FILES)).toBeNull()
  })

  it('índice e citações', () => {
    expect(outlineOf('# A\ntexto\n```\n# não\n```\n## B **forte**')).toEqual([
      { level: 1, text: 'A' },
      { level: 2, text: 'B forte' },
    ])
    expect(backlinkSnippet('Antes de tudo, ver [[8-REVENUE|compras]] no app.', '8-REVENUE')).toContain(
      '[[8-REVENUE|compras]]',
    )
    expect(backlinkSnippet('Sem link para 8-REVENUE aqui', '8-REVENUE')).toBeNull()
  })
})
