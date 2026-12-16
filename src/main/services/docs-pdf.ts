import { DOC_TYPES } from '../../shared/doc-types'
import type { DocPdfInput } from '../../shared/docs'
import { printHtmlToPdf } from './html-pdf'

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )

const dateBr = (value: string | number): string => {
  if (typeof value === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)
    if (m) return `${m[3]}/${m[2]}/${m[1]}`
  }
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR')
}

/**
 * Página do PDF: mesma capa e mesmo estilo do Tech Lead Docs (selo do tipo,
 * título, Status / Autor / Criado em / Atualizado em / Exportado em, tags),
 * com a cor de destaque do tipo. `doc.html` vem sanitizado da interface, e a
 * página ainda roda sem JavaScript e com CSP que só deixa imagens embutidas.
 */
export function buildDocPdfHtml(doc: DocPdfInput, now = new Date()): string {
  const meta = DOC_TYPES.find((t) => t.id === doc.type)
  const C = meta ?? { bg: '#dcfce7', text: '#14532d', accent: '#10b981' }
  const title = esc(doc.title || 'Documento sem título')
  const type = esc(doc.typeLabel || 'DOC')
  const created = doc.created ? dateBr(doc.created) : ''
  const updated = doc.updated ? dateBr(doc.updated) : ''
  const exported = now.toLocaleDateString('pt-BR')
  const item = (label: string, value: string): string =>
    value
      ? `<div class="cover-meta-item"><span class="cover-meta-label">${label}</span><span class="cover-meta-value">${value}</span></div>`
      : ''

  const css = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff}
@page{size:A4}
body{font-family:"Inter","Segoe UI","Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji","Helvetica Neue",Arial,sans-serif;color:#1e293b;line-height:1.7;font-size:10.5pt;-webkit-font-smoothing:antialiased;word-wrap:break-word;overflow-wrap:break-word;hyphens:auto;orphans:2;widows:2}
.cover{padding:0 0 28px;margin:0 0 28px;border-bottom:3px solid ${C.accent};page-break-after:avoid}
.cover-badge{display:inline-block;background:${C.bg};color:${C.text};padding:5px 14px;border-radius:999px;font-size:9pt;font-weight:700;letter-spacing:1px;text-transform:uppercase;margin-bottom:14px}
.cover-title{font-size:24pt;line-height:1.2;font-weight:700;color:#0f172a;margin:0 0 18px;letter-spacing:-.4px;word-wrap:break-word;overflow-wrap:anywhere}
.cover-meta{display:flex;gap:22px;flex-wrap:wrap;font-size:10pt;color:#475569;margin-bottom:6px}
.cover-meta-item{display:flex;flex-direction:column;gap:2px;min-width:90px}
.cover-meta-label{font-size:8pt;text-transform:uppercase;letter-spacing:.7px;color:#94a3b8;font-weight:700}
.cover-meta-value{font-size:10pt;color:#0f172a;font-weight:500}
.cover-tags{margin-top:14px;display:flex;gap:6px;flex-wrap:wrap}
.cover-tag{background:#f1f5f9;color:#475569;padding:3px 10px;border-radius:4px;font-size:9pt;border:1px solid #e2e8f0}
.content h1{font-size:18pt;color:#0f172a;margin:32px 0 14px;font-weight:700;padding-bottom:6px;border-bottom:2px solid ${C.accent};page-break-after:avoid}
.content h1:first-child{margin-top:0}
.content h2{font-size:14pt;color:#0f172a;margin:24px 0 10px;font-weight:600;page-break-after:avoid}
.content h3{font-size:12pt;color:#1e293b;margin:20px 0 8px;font-weight:600;page-break-after:avoid}
.content h4{font-size:10.5pt;color:#334155;margin:16px 0 6px;font-weight:600;page-break-after:avoid}
.content h5,.content h6{font-size:10pt;color:#475569;margin:12px 0 4px;font-weight:600;text-transform:uppercase;letter-spacing:.5px}
.content p{margin:0 0 12px;orphans:2;widows:2}
.content p:has(> img:only-child){orphans:1;widows:1;page-break-inside:auto;break-inside:auto;margin:14px 0}
strong{color:#0f172a;font-weight:600}
em{color:#334155}
mark{background:#fef08a;color:inherit;padding:0 2px;border-radius:2px}
a{color:${C.accent};text-decoration:none;border-bottom:1px solid ${C.bg};word-break:break-all}
ul,ol{margin:8px 0 14px;padding-left:24px}
li{margin:4px 0;page-break-inside:avoid}
li > ul,li > ol{margin:4px 0}
code{background:#f1f5f9;color:#be185d;padding:1px 6px;border-radius:4px;font-family:"JetBrains Mono","Consolas","Cascadia Code","Courier New",monospace;font-size:9pt;border:1px solid #e2e8f0;word-break:break-word}
pre{background:#0f172a;color:#e2e8f0;padding:14px 18px;border-radius:8px;margin:14px 0;font-size:9pt;line-height:1.55;border-left:3px solid ${C.accent};white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere;page-break-inside:auto;break-inside:auto;max-width:100%}
pre code,pre code *{background:transparent;color:inherit;padding:0;font-size:inherit;border:none;white-space:pre-wrap;word-wrap:break-word;overflow-wrap:anywhere}
blockquote{margin:14px 0;padding:10px 16px;background:${C.bg};border-left:4px solid ${C.accent};color:#334155;border-radius:0 6px 6px 0;page-break-inside:avoid}
blockquote p{margin:0 0 6px}
blockquote p:last-child{margin-bottom:0}
.content table{border-collapse:collapse;width:100%;margin:14px 0;font-size:9.5pt;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;table-layout:auto;page-break-inside:auto}
.content thead{background:${C.accent};display:table-header-group}
.content th{color:#fff;padding:9px 11px;text-align:left;font-weight:600;font-size:9pt;word-wrap:break-word;overflow-wrap:break-word}
.content td{padding:8px 11px;border-top:1px solid #e2e8f0;color:#1e293b;word-wrap:break-word;overflow-wrap:break-word;vertical-align:top}
.content tbody tr:nth-child(even){background:#f8fafc}
.content tr{page-break-inside:avoid}
hr{border:none;border-top:1px solid #e2e8f0;margin:22px 0}
img{max-width:100%;max-height:85vh;height:auto;border-radius:6px;margin:14px auto;display:block;break-inside:auto;page-break-inside:auto;object-fit:contain}
.doc-diagram{margin:14px 0;text-align:center;page-break-inside:avoid}
.doc-diagram svg{max-width:100%;height:auto}
.doc-missing{margin:10px 0;padding:8px 12px;border:1px dashed #cbd5e1;border-radius:6px;color:#64748b;font-size:9pt}
input[type=checkbox]{margin-right:6px;vertical-align:middle}
.pdf-footer{margin-top:36px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:8.5pt;color:#94a3b8;display:flex;justify-content:space-between;page-break-before:avoid}
`
  return (
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">' +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:">` +
    `<title>${title}</title><style>${css}</style></head><body>` +
    '<section class="cover">' +
    `<div class="cover-badge">${type}</div>` +
    `<h1 class="cover-title">${title}</h1>` +
    '<div class="cover-meta">' +
    item('Status', esc(doc.status || 'Draft')) +
    item('Autor', esc(doc.author || 'Sem autor')) +
    item('Criado em', created) +
    item('Atualizado em', updated) +
    item('Exportado em', exported) +
    '</div>' +
    (doc.tags.length
      ? `<div class="cover-tags">${doc.tags.map((t) => `<span class="cover-tag">${esc(t)}</span>`).join('')}</div>`
      : '') +
    '</section>' +
    `<section class="content">${doc.html}</section>` +
    `<footer class="pdf-footer"><span>${title} — ${type}</span><span>Tech Lead Docs · gerado em ${exported}</span></footer>` +
    '</body></html>'
  )
}

/** Gera o PDF do documento (A4) em `target`. */
export function exportDocPdf(doc: DocPdfInput, target: string): Promise<void> {
  return printHtmlToPdf(buildDocPdfHtml(doc), target, { top: 0.7, bottom: 0.7, left: 0.65, right: 0.65 })
}
