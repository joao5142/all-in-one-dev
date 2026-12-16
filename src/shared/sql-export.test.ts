import { unzipSync, strFromU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { toCsv } from './sql'
import { columnLetter, toJson, toXlsx } from './sql-export'

const result = {
  columns: [{ name: 'id' }, { name: 'nome' }, { name: 'id' }, { name: 'ok' }],
  rows: [
    [1, '=HYPERLINK("http://x")', 7, true],
    [2, 'Ana & <Bia>', null, false],
    [-3.5, '-12,5', 0, null],
  ],
}

describe('exportar resultado', () => {
  it('CSV neutraliza fórmulas e mantém números negativos', () => {
    const csv = toCsv(result)
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`)
    expect(csv).toContain('-12,5')
    expect(csv).not.toContain("'-12,5")
  })

  it('JSON com nomes de coluna únicos', () => {
    const rows = JSON.parse(toJson(result))
    expect(rows[0]).toEqual({ id: 1, nome: '=HYPERLINK("http://x")', id_2: 7, ok: true })
    expect(rows[1].id_2).toBeNull()
  })

  it('xlsx é um zip válido, com texto em linha (nunca fórmula) e XML escapado', () => {
    const files = unzipSync(toXlsx(result))
    expect(Object.keys(files).sort()).toEqual(
      [
        '[Content_Types].xml',
        '_rels/.rels',
        'xl/_rels/workbook.xml.rels',
        'xl/styles.xml',
        'xl/workbook.xml',
        'xl/worksheets/sheet1.xml',
      ].sort(),
    )
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml'])
    expect(sheet).not.toContain('<f>')
    expect(sheet).toContain(
      '<c r="B2" t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;http://x&quot;)</t></is></c>',
    )
    expect(sheet).toContain('Ana &amp; &lt;Bia&gt;')
    expect(sheet).toContain('<c r="A4"><v>-3.5</v></c>')
    expect(sheet).toContain('<c r="D2" t="b"><v>1</v></c>')
    expect(sheet).not.toContain('r="C3"')
  })

  it('letras das colunas', () => {
    expect([0, 25, 26, 701, 702].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA'])
  })
})
