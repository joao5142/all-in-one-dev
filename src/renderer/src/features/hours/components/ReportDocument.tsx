import type { CSSProperties, ReactNode } from 'react'
import {
  dateBr,
  daysInMonth,
  entryAmount,
  entryDateLabel,
  formatDuration,
  formatMoney,
  monthLabel,
  reportShowsHours,
  summarizeMonth,
  type HoursBranding,
  type HoursEntry,
  type HoursProject,
} from '@shared/hours'
import { renderMarkdown } from '@/lib/markdown'

interface ReportDocumentProps {
  branding: HoursBranding
  project: HoursProject
  month: string
  entries: HoursEntry[]
}

const INK = '#16181d'
const GREY = '#5b6170'
const RULE = '#e3e5ea'
const SOFT = '#f3f4f7'

/**
 * A folha do relatório do mês (papel claro). O mesmo componente aparece na
 * pré-visualização e na janela oculta que vira PDF, então o que se vê é o que sai.
 *
 * Horas e valor por hora só aparecem quando a cobrança do projeto é por hora.
 */
export function ReportDocument({ branding, project, month, entries }: ReportDocumentProps) {
  const summary = summarizeMonth(project, entries)
  const withHours = reportShowsHours(project)
  const accent = branding.accent
  const dot = branding.brand.lastIndexOf('.')
  const [brandHead, brandTail] =
    dot > 0 ? [branding.brand.slice(0, dot), branding.brand.slice(dot)] : [branding.brand, '']

  const billingLine =
    project.billing === 'hourly'
      ? `${project.service || 'Hora trabalhada'} · ${formatMoney(project.hourlyRate)}/h`
      : project.billing === 'fixed'
        ? 'Valor fixo mensal'
        : null

  return (
    <div
      className="report-doc flex flex-col gap-6 font-sans text-[13px] leading-normal"
      style={{ color: INK }}
    >
      <header
        className="flex items-end justify-between gap-6 pb-4"
        style={{ borderBottom: `3px solid ${accent}` }}
      >
        <div className="font-mono text-[30px] font-bold leading-none tracking-tight">
          {brandHead}
          <span style={{ color: accent }}>{brandTail}</span>
        </div>
        <div className="text-right">
          <div className="text-xs" style={{ color: GREY }}>
            {withHours ? 'Relatório de horas' : 'Relatório de atividades'}
          </div>
          <h1 className="m-0 text-2xl font-bold leading-tight">{monthLabel(month)}</h1>
        </div>
      </header>

      <div className="flex gap-6">
        <Info title="Prestador" lines={[branding.brand, branding.name, branding.document]} />
        <Info title="Cliente" lines={[project.client || project.name, `Projeto: ${project.name}`]} />
        <Info
          title={billingLine ? 'Período e cobrança' : 'Período'}
          lines={[`${dateBr(`${month}-01`)} a ${dateBr(`${month}-${daysInMonth(month)}`)}`, billingLine]}
        />
      </div>

      {/* As caixas de resumo podem ser ocultadas por projeto (Exportar PDF → Mostrar o resumo). */}
      {project.showSummaryInPdf && (
        <div className="flex gap-3">
          {withHours ? (
            <>
              <Box label="Horas no mês" value={formatDuration(summary.minutes)} />
              <Box label="Valor por hora" value={formatMoney(project.hourlyRate)} />
              <Box label="Total do mês" value={formatMoney(summary.amount ?? 0)} accent={accent} />
            </>
          ) : (
            <>
              <Box label="Dias trabalhados" value={String(summary.workedDays)} />
              {summary.vacationDays > 0 && (
                <Box
                  label="Férias"
                  value={`${summary.vacationDays} ${summary.vacationDays === 1 ? 'dia' : 'dias'}`}
                />
              )}
              {project.billing === 'fixed' && summary.amount !== null ? (
                <Box label="Valor do mês" value={formatMoney(summary.amount)} accent={accent} />
              ) : (
                <Box label="Lançamentos" value={String(summary.entries)} />
              )}
            </>
          )}
        </div>
      )}

      <table className="report-table w-full text-xs">
        <thead>
          <tr>
            <Th width={withHours ? '17%' : '19%'}>Data</Th>
            <Th width={withHours ? '55%' : '81%'}>O que foi feito</Th>
            {withHours && (
              <>
                <Th width="11%" right>
                  Horas
                </Th>
                <Th width="17%" right>
                  Valor
                </Th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const amount = entryAmount(project, entry)
            return (
              <tr key={entry.id}>
                <th scope="row" className="whitespace-nowrap text-left font-mono font-normal" style={cell}>
                  {entryDateLabel(entry)}
                </th>
                <td style={cell}>
                  {entry.kind === 'work' ? (
                    <div className="font-semibold">{entry.title}</div>
                  ) : (
                    <div style={{ color: GREY }}>{entry.title}</div>
                  )}
                  {entry.detailsInPdf && entry.details && (
                    <div
                      className="report-md"
                      style={{ color: GREY }}
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(entry.details) }}
                    />
                  )}
                </td>
                {withHours && (
                  <>
                    <td className="text-right font-mono" style={cell}>
                      {entry.kind === 'work' ? formatDuration(entry.minutes) || '–' : '–'}
                    </td>
                    <td className="text-right font-mono" style={cell}>
                      {amount !== null ? formatMoney(amount) : '–'}
                    </td>
                  </>
                )}
              </tr>
            )
          })}
          {entries.length === 0 && (
            <tr>
              <th scope="row" className="text-left font-normal" style={{ ...cell, color: GREY }}>
                –
              </th>
              <td style={{ ...cell, color: GREY }}>Nenhum lançamento neste mês.</td>
              {withHours && (
                <>
                  <td style={cell} />
                  <td style={cell} />
                </>
              )}
            </tr>
          )}
        </tbody>
        {withHours && entries.length > 0 && (
          <tfoot>
            <tr className="font-bold">
              <th scope="row" className="text-left" style={foot}>
                Total
              </th>
              <td style={foot} />
              <td className="text-right font-mono" style={foot}>
                {formatDuration(summary.minutes)}
              </td>
              <td className="text-right font-mono" style={foot}>
                {formatMoney(summary.amount ?? 0)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  )
}

const cell: CSSProperties = { padding: '8px 10px', borderBottom: `1px solid ${RULE}`, verticalAlign: 'top' }
const foot: CSSProperties = { padding: '10px', borderTop: `2px solid ${INK}` }

function Th({ children, width, right }: { children: ReactNode; width: string; right?: boolean }) {
  return (
    <th
      scope="col"
      className="font-semibold"
      style={{
        width,
        textAlign: right ? 'right' : 'left',
        padding: '8px 10px',
        borderBottom: `2px solid ${INK}`,
      }}
    >
      {children}
    </th>
  )
}

function Info({ title, lines }: { title: string; lines: Array<string | null> }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 text-xs font-semibold" style={{ color: GREY }}>
        {title}
      </div>
      {lines.filter(Boolean).map((line, i) => (
        <div key={i} className="wrap-break-word">
          {line}
        </div>
      ))}
    </div>
  )
}

function Box({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div
      className="min-w-0 flex-1 rounded-lg px-3.5 py-3"
      style={{ background: accent ?? SOFT, color: accent ? '#fff' : INK }}
    >
      <div className="text-xs" style={{ color: accent ? 'rgba(255,255,255,0.85)' : GREY }}>
        {label}
      </div>
      <div className="font-mono text-xl font-semibold">{value}</div>
    </div>
  )
}
