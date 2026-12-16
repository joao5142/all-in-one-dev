import { buildXmlSummary, type XmlProfile } from '../lib/xml'
import { TissSummaryView } from './TissSummaryView'

const kb = (n: number): string => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1).replace('.', ',')} KB`)

/** Resumo de qualquer XML e, quando o arquivo é TISS, o resumo do lote. */
export function SummaryView({ content, profile }: { content: string; profile: XmlProfile | null }) {
  const s = buildXmlSummary(content)
  if (!s) return <p className="p-6 text-center text-ink-muted">O XML não pôde ser lido.</p>
  const cards: Array<[string, string]> = [
    ['Elemento raiz', s.root],
    ['Versão · codificação', [s.version, s.encoding].filter(Boolean).join(' · ') || 'sem declaração'],
    ['Tamanho', kb(s.bytes)],
    ['Elementos', String(s.elements)],
    ['Atributos', String(s.attributes)],
    ['Profundidade', `${s.depth} níveis`],
    ['Textos', String(s.textNodes)],
    ['Comentários · CDATA', `${s.comments} · ${s.cdata}`],
  ]
  return (
    <div className="flex flex-col gap-5 p-4">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-line bg-bg px-3 py-2">
            <div className="text-xs text-ink-muted">{label}</div>
            <div className="break-all font-semibold">{value}</div>
          </div>
        ))}
      </div>

      {s.namespaces.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold text-ink-faint">Namespaces</h3>
          {s.namespaces.map((n) => (
            <div key={n.prefix} className="flex gap-3 font-mono text-xs">
              <span className="w-28 flex-none text-hue">{n.prefix}</span>
              <span className="break-all">{n.uri}</span>
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-1.5">
        <h3 className="text-xs font-semibold text-ink-faint">Tags mais usadas</h3>
        <div className="flex flex-wrap gap-1.5">
          {s.tags.map((t) => (
            <span key={t.name} className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-xs">
              {t.name} <span className="text-ink-faint">{t.count}</span>
            </span>
          ))}
        </div>
      </section>

      {profile?.id === 'tiss' && (
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-semibold text-ink-faint">Lote {profile.label}</h3>
          <TissSummaryView content={content} />
        </section>
      )}
    </div>
  )
}
