import { strToU8, zipSync } from 'fflate'
import { toCsv, type SqlCell, type SqlResult } from './sql'

export type ExportFormat = 'csv' | 'json' | 'xlsx'

export const EXPORT_FORMATS: { id: ExportFormat; label: string; ext: string }[] = [
  { id: 'csv', label: 'CSV (Excel em português)', ext: 'csv' },
  { id: 'json', label: 'JSON', ext: 'json' },
  { id: 'xlsx', label: 'Excel (.xlsx)', ext: 'xlsx' },
]

/** Limite de células exportadas de uma vez (o resultado já vem limitado pela consulta). */
export const EXPORT_MAX_CELLS = 2_000_000

export function isExportFormat(v: unknown): v is ExportFormat {
  return v === 'csv' || v === 'json' || v === 'xlsx'
}

/** Nomes únicos para as chaves do JSON: "id", "id" -> "id", "id_2". */
function uniqueNames(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((n) => {
    const base = n || 'coluna'
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return count === 1 ? base : `${base}_${count}`
  })
}

export function toJson(result: Pick<SqlResult, 'columns' | 'rows'>): string {
  const keys = uniqueNames(result.columns.map((c) => c.name))
  const rows = result.rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, r[i] ?? null])))
  return JSON.stringify(rows, null, 2) + '\n'
}

// ---------------------------------------------------------------- xlsx

/** Escapa para XML e tira caracteres de controle que o Excel recusa. */
function xml(s: string): string {
  return (
    s
      // eslint-disable-next-line no-control-regex -- tira caracteres de controle de propósito
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  )
}

/** 0 -> A, 25 -> Z, 26 -> AA. */
export function columnLetter(i: number): string {
  let n = i + 1
  let s = ''
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function cell(ref: string, v: SqlCell, style = 0): string {
  const s = style ? ` s="${style}"` : ''
  if (v === null) return ''
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`
  if (typeof v === 'boolean') return `<c r="${ref}" t="b"${s}><v>${v ? 1 : 0}</v></c>`
  // Sempre texto em linha: nunca vira fórmula, mesmo começando com "=".
  const text = String(v).slice(0, 32_767)
  return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xml(text)}</t></is></c>`
}

/** Planilha de uma aba, com a linha de títulos em negrito e congelada. */
export function toXlsx(result: Pick<SqlResult, 'columns' | 'rows'>, sheetName = 'Resultado'): Uint8Array {
  const rows: string[] = []
  const header = result.columns.map((c, i) => cell(`${columnLetter(i)}1`, c.name, 1)).join('')
  rows.push(`<row r="1">${header}</row>`)
  result.rows.forEach((r, ri) => {
    const n = ri + 2
    rows.push(`<row r="${n}">${r.map((v, ci) => cell(`${columnLetter(ci)}${n}`, v)).join('')}</row>`)
  })
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    `<sheetData>${rows.join('')}</sheetData></worksheet>`
  const name = xml(sheetName.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Resultado')
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        `<sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
        '</Relationships>',
    ),
    'xl/styles.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
        '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
        '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
        '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
        '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
        '</styleSheet>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  }
  return zipSync(files, { level: 6 })
}

/** Conteúdo do arquivo no formato pedido. */
export function exportResult(
  result: Pick<SqlResult, 'columns' | 'rows'>,
  format: ExportFormat,
): string | Uint8Array {
  if (format === 'csv') return toCsv(result)
  if (format === 'json') return toJson(result)
  return toXlsx(result)
}
