import { dateBr, formatMoney, type HoursBranding } from '../../shared/hours'
import { linesOf, proposalTotals, type Proposal } from '../../shared/proposals'

const esc = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
const MONO = `'JetBrains Mono','Cascadia Code',Consolas,'Courier New',monospace`
const hoursText = (h: number): string => `${String(h).replace('.', ',')} h`
const safeColor = (c: string): string => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#4338ca')

/**
 * Página do PDF da proposta, com a mesma identidade do relatório de horas
 * (marca no topo, linha na cor de destaque, caixas de resumo). Tudo que vem
 * do usuário passa por `esc`; a página roda sem JavaScript.
 */
export function buildProposalHtml(p: Proposal, branding: HoursBranding, now = new Date()): string {
  const A = safeColor(branding.accent)
  const t = proposalTotals(p)
  const showHours = p.steps.some((s) => s.hours)
  const showValues = p.billing !== 'fixed'
  const [brandA, brandB] = branding.brand.includes('.')
    ? [
        branding.brand.slice(0, branding.brand.lastIndexOf('.')),
        branding.brand.slice(branding.brand.lastIndexOf('.')),
      ]
    : [branding.brand, '']

  const block = (title: string, lines: string[]): string =>
    `<div class="col"><div class="label">${title}</div>${lines
      .filter(Boolean)
      .map((l) => `<div>${esc(l)}</div>`)
      .join('')}</div>`
  const list = (title: string, text: string): string => {
    const items = linesOf(text)
    return items.length
      ? `<div class="col"><h2>${title}</h2><ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>`
      : ''
  }

  const rows = p.steps
    .filter((s) => s.title.trim() || s.description.trim())
    .map(
      (s, i) =>
        `<tr><td class="mono">${i + 1}</td><td><div class="step">${esc(s.title)}</div>${
          s.description.trim() ? `<div class="muted">${esc(s.description)}</div>` : ''
        }</td>${showHours ? `<td class="num">${s.hours ? hoursText(s.hours) : '—'}</td>` : ''}${
          showValues ? `<td class="num">${formatMoney(t.stepAmounts[p.steps.indexOf(s)] ?? 0)}</td>` : ''
        }</tr>`,
    )
    .join('')
  const table = rows
    ? `<section><h2>Escopo${showValues ? ' e investimento' : ''}</h2><table><thead><tr><th style="width:6%">#</th><th>Etapa</th>${
        showHours ? '<th class="num" style="width:13%">Horas</th>' : ''
      }${showValues ? '<th class="num" style="width:22%">Valor</th>' : ''}</tr></thead><tbody>${rows}</tbody>${
        showHours || showValues
          ? `<tfoot><tr><th colspan="2" style="text-align:left">Total</th>${
              showHours ? `<td class="num">${hoursText(t.hours)}</td>` : ''
            }${showValues ? `<td class="num">${formatMoney(t.total)}</td>` : ''}</tr></tfoot>`
          : ''
      }</table></section>`
    : ''

  const box = (label: string, value: string, strong = false): string =>
    `<div class="box${strong ? ' strong' : ''}"><div class="box-label">${label}</div><div class="box-value">${value}</div></div>`
  const boxes = [
    p.weeks ? box('Prazo', `${String(p.weeks).replace('.', ',')} semana${p.weeks === 1 ? '' : 's'}`) : '',
    p.billing === 'hourly' && p.hourlyRate ? box('Valor por hora', formatMoney(p.hourlyRate)) : '',
    t.entry > 0 ? box(`Entrada (${String(p.entryPercent).replace('.', ',')}%)`, formatMoney(t.entry)) : '',
    box('Investimento total', formatMoney(t.total), true),
  ].join('')

  const css = `
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff}
@page{size:A4}
body{font-family:Inter,"Segoe UI","Helvetica Neue",Arial,sans-serif;color:#16181d;font-size:9.5pt;line-height:1.55;-webkit-font-smoothing:antialiased;overflow-wrap:break-word}
.head{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding-bottom:14px;border-bottom:3px solid ${A}}
.brand{font:700 23pt ${MONO};letter-spacing:-.02em;white-space:nowrap}
.brand span{color:${A}}
.head-right{text-align:right;min-width:0}
.small{font-size:9pt;color:#5b6170}
h1{margin:0;font-size:16.5pt;line-height:1.2;font-weight:700}
h2{margin:0 0 5px;font-size:10.5pt;font-weight:700;page-break-after:avoid}
section,.row{margin-top:18px}
.row{display:flex;gap:22px}
.col{flex:1;min-width:0}
.label{font-size:9pt;font-weight:700;color:#5b6170;margin-bottom:3px}
p{margin:0;white-space:pre-wrap}
table{width:100%;border-collapse:collapse;font-size:9pt}
th{text-align:left;padding:6px 8px;font-weight:700;border-bottom:2px solid #16181d}
td{padding:6px 8px;border-bottom:1px solid #d5d8df;vertical-align:top}
tr{page-break-inside:avoid}
tfoot th,tfoot td{border-top:2px solid #16181d;border-bottom:none;font-weight:700;padding:8px}
.num{text-align:right;font-family:${MONO};white-space:nowrap}
.mono{font-family:${MONO}}
.step{font-weight:600}
.muted{color:#5b6170}
.boxes{display:flex;gap:10px;margin-top:18px;page-break-inside:avoid}
.box{flex:1;padding:10px 12px;border-radius:7px;background:#f3f4f7}
.box.strong{background:${A};color:#fff}
.box-label{font-size:9pt}
.box-value{font:700 13.5pt ${MONO};white-space:nowrap}
ul{margin:0;padding-left:16px}
li{margin:1px 0}
.sign{display:flex;gap:36px;margin-top:56px;page-break-inside:avoid}
.sign div{flex:1;border-top:1px solid #16181d;padding-top:4px;font-size:9pt;color:#5b6170}
.foot{margin-top:22px;padding-top:9px;border-top:1px solid #d5d8df;font-size:9pt;color:#5b6170}
`
  const provider = [branding.brand, branding.name, branding.document ? `CNPJ/CPF ${branding.document}` : '']
  const dates = [`Emitida em ${dateBr(p.issuedAt)}`, p.validUntil ? `Válida até ${dateBr(p.validUntil)}` : '']
  const conditions = list('Condições', p.terms)
  const out = list('Fora do escopo', p.outOfScope)
  return (
    '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8">' +
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">` +
    `<title>${esc(p.title || 'Proposta')}</title><style>${css}</style></head><body>` +
    `<div class="head"><div class="brand">${esc(brandA)}<span>${esc(brandB)}</span></div>` +
    `<div class="head-right"><div class="small">Proposta comercial nº ${esc(p.number)}</div><h1>${esc(p.title || 'Proposta sem título')}</h1></div></div>` +
    `<div class="row">${block('Prestador', provider)}${block('Cliente', [p.client || '—', p.contact])}${block('Datas', dates)}</div>` +
    (p.context.trim() ? `<section><h2>Contexto</h2><p>${esc(p.context.trim())}</p></section>` : '') +
    table +
    `<div class="boxes">${boxes}</div>` +
    (conditions || out ? `<div class="row">${conditions}${out}</div>` : '') +
    `<div class="sign"><div>${esc(branding.name || branding.brand)}</div><div>${esc(p.client || 'Cliente')} · aceite e data</div></div>` +
    `<div class="foot">${esc([branding.brand, branding.email].filter(Boolean).join(' · '))} · proposta gerada em ${now.toLocaleDateString('pt-BR')}</div>` +
    '</body></html>'
  )
}
