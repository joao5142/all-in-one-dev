import { buildTissSummary } from '../lib/xml'

const FIELDS: Array<[keyof NonNullable<ReturnType<typeof buildTissSummary>>, string]> = [
  ['numeroLote', 'Lote'],
  ['tipoTransacao', 'Tipo de transação'],
  ['sequencialTransacao', 'Sequencial'],
  ['dataRegistro', 'Data do registro'],
  ['horaRegistro', 'Hora'],
  ['versaoPadrao', 'Versão do padrão'],
  ['origemNome', 'Prestador'],
  ['origemDocumento', 'Documento / código do prestador'],
  ['origemRegistroANS', 'Registro ANS (origem)'],
  ['destinoRegistroANS', 'Registro ANS (operadora)'],
  ['totalLotes', 'Lotes'],
  ['totalGuias', 'Guias'],
  ['valorTotal', 'Valor total'],
  ['hash', 'Hash'],
]

export function TissSummaryView({ content }: { content: string }) {
  const summary = buildTissSummary(content)
  if (!summary) return null
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
      {FIELDS.map(([key, label]) => (
        <div key={key} className="rounded-lg border border-line bg-bg px-3 py-2">
          <div className="text-xs text-ink-muted">{label}</div>
          <div className="break-all font-semibold">{String(summary[key] || '—')}</div>
        </div>
      ))}
      {summary.tiposGuia.length > 0 && (
        <div className="rounded-lg border border-line bg-bg px-3 py-2">
          <div className="text-xs text-ink-muted">Tipos de guia</div>
          <div className="font-semibold">{summary.tiposGuia.join(', ')}</div>
        </div>
      )}
    </div>
  )
}
