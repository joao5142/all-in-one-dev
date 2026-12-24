import { describe, expect, it } from 'vitest'
import { codeSections, codeTitles, commentBullet, isCodeRule, lineKind, lineSpans, markdownSections, textSections } from './note-text' // prettier-ignore

const kinds = (text: string) => {
  const l = text.split('\n')
  return l.map((x, i) => lineKind(x, l[i - 1], l[i + 1]))
}
const parts = (line: string) =>
  lineSpans(line, lineKind(line, '', '')).map((s) => [s.kind, line.slice(s.from, s.to)])

describe('texto comum', () => {
  it('reconhece os títulos', () => {
    const note =
      'Reunião - 22/12\n\nDECISÕES\n- a\n\nContatos:\nNome: Ana\n\nPendências\n1. b\n\nResumo\n======\nfim'
    expect(kinds(note)).toEqual([
      'first', 'text', 'title', 'text', 'text', 'title', 'text', 'text', 'title', 'text', 'text', 'title', 'rule', 'text',
    ]) // prettier-ignore
    expect(textSections(note).map((s) => [s.line, s.text])).toEqual([
      [2, 'Decisões'],
      [5, 'Contatos'],
      [8, 'Pendências'],
      [11, 'Resumo'],
    ])
  })

  it('não toma frase, chave nem endereço por título', () => {
    for (const l of [
      'A Marina pediu para avisar os clientes.',
      'AKIA12XYZ98ABCD',
      'https://exemplo.com/a:',
      'Liguei ontem',
      'OK',
      'USUARIO: joao',
    ])
      expect(lineKind(l, 'antes', 'depois'), l).toBe('text')
  })

  it('separa comando de frase', () => {
    expect(parts('docker compose up -d --build')).toEqual([
      ['bin', 'docker'],
      ['flag', '-d'],
      ['flag', '--build'],
    ])
    expect(lineKind('find o erro no servidor é difícil', 'a', 'b')).toBe('text')
    expect(lineKind('git é ótimo para isso.', 'a', 'b')).toBe('text')
  })

  it('colore o que ajuda a achar', () => {
    expect(parts('- Entra dia 15/01, às 9h, por R$ 4.800,00.')).toEqual([
      ['marker', '-'],
      ['date', '15/01'],
      ['date', '9h'],
      ['money', 'R$ 4.800,00'],
    ])
    expect(parts('E-mail: marina@exemplo.com')).toEqual([
      ['name', 'E-mail:'],
      ['link', 'marina@exemplo.com'],
    ])
    expect(parts('Fone: (11) 5555-0142')).toEqual([
      ['name', 'Fone:'],
      ['phone', '(11) 5555-0142'],
    ])
    expect(parts('veja https://a.com/x?b=1.')).toEqual([['link', 'https://a.com/x?b=1']])
    expect(parts('10.0.0.1/24 e 129.23141.213.23')).toEqual([])
  })
})

describe('código', () => {
  const sql =
    '-- =====\n-- Conta de teste\n--   * um item\n-- =====\n-- solto\n\n-- -----\n-- BLOCO 0 - Parâmetros. Único lugar.\n-- -----\nSET @a = 1;'
  it('acha os títulos entre traços, e só eles', () => {
    expect([...codeTitles(sql.split('\n')).keys()]).toEqual([1, 7])
    expect(codeSections(sql).map((s) => s.text)).toEqual(['Conta de teste', 'Parâmetros'])
  })
  it('traço e marcador', () => {
    expect([isCodeRule('-- ===='), isCodeRule('# -----'), isCodeRule('-- a ===='), isCodeRule('--')]).toEqual([true, true, false, false]) // prettier-ignore
    expect(commentBullet('--   * item')).toBe(5)
    expect(commentBullet('-- a * b')).toBe(-1)
  })
})

it('títulos do Markdown com a linha, fora dos blocos', () => {
  expect(markdownSections('# A\n```\n# não\n```\n## **B**')).toEqual([
    { line: 0, level: 1, text: 'A' },
    { line: 4, level: 2, text: 'B' },
  ])
})
