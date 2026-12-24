import { describe, expect, it } from 'vitest'
import { appMarkdown } from './markdown-parser'

const tables = (text: string) => {
  const out: string[] = []
  appMarkdown()
    .language.parser.parse(text)
    .iterate({ enter: (n) => void (n.name === 'Table' && out.push(text.slice(n.from, n.to))) })
  return out
}

describe('tabelas no editor', () => {
  it('aceita espaço no fim da linha dos traços', () => {
    const t = '| # | Tema |\n|---|------| \n| T1 | Equipe\n| T2 | Outra |'
    expect(tables(`Antes\n\n${t}\n\nfim`)).toEqual([t])
    expect(tables(`colada no texto\n${t}\n\nfim`)).toEqual([t])
  })
  it('continua recusando o que não é tabela', () => {
    expect(tables('| a | b |\n| texto | --- |\n')).toEqual([])
    expect(tables('| a | b |\n|---| \n')).toEqual([])
  })
})
