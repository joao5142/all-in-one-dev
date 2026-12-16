import { useDeferredValue, useMemo, useState } from 'react'
import { copyText } from '@/lib/clipboard'
import { cn } from '@/lib/cn'
import { runXPath } from '../lib/xml'

const EXAMPLES = ['//*', "//*[local-name()='item']", '//@id', 'count(//*)']

/** Consulta XPath no arquivo aberto, com o resultado enquanto digita. */
export function XPathView({ content }: { content: string }) {
  const [expr, setExpr] = useState('')
  const deferred = useDeferredValue(expr)
  const result = useMemo(() => runXPath(content, deferred), [content, deferred])
  return (
    <div className="flex flex-col gap-3 px-6 py-4">
      <input
        aria-label="Expressão XPath"
        value={expr}
        autoFocus
        onChange={(e) => setExpr(e.target.value)}
        placeholder="//cliente[@ativo='true']/nome"
        className="h-9 rounded-lg border border-line bg-bg px-3 font-mono text-[13px]"
      />
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-faint">
        Exemplos:
        {EXAMPLES.map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => setExpr(e)}
            className="rounded-md bg-surface-2 px-2 py-0.5 font-mono text-ink-muted hover:text-ink"
          >
            {e}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink-faint">
        Prefixos declarados no arquivo (ex.: <code>ans:</code>) valem na expressão. Com namespace padrão, use{' '}
        <code>local-name()</code> ou só <code>//nome</code>.
      </p>
      {result.error ? (
        <p role="alert" className="text-[13px] text-danger">
          {result.error}
        </p>
      ) : (
        deferred.trim() && (
          <>
            <p className="text-xs font-semibold text-ink-muted" aria-live="polite">
              {result.total === 0
                ? 'Nada encontrado.'
                : `${result.total} ${result.total === 1 ? 'resultado' : 'resultados'}${result.total > result.matches.length ? ` (mostrando ${result.matches.length})` : ''}`}
            </p>
            <ul
              aria-label="Resultados do XPath"
              className="flex flex-col divide-y divide-line rounded-xl border border-line"
            >
              {result.matches.map((m, i) => (
                <li key={i} className="flex items-start gap-3 px-3 py-2 text-xs">
                  <span
                    className={cn(
                      'w-16 flex-none rounded-sm px-1.5 text-center',
                      m.kind === 'valor' ? 'bg-hue/15 text-hue' : 'bg-surface-2 text-ink-muted',
                    )}
                  >
                    {m.kind}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-all font-mono text-ink-faint">{m.path}</span>
                    <span className="block break-all font-mono">{m.value || '(vazio)'}</span>
                  </span>
                  <button
                    type="button"
                    className="flex-none text-ink-faint hover:text-ink"
                    onClick={() => void copyText(m.value, 'Valor copiado')}
                  >
                    copiar
                  </button>
                </li>
              ))}
            </ul>
          </>
        )
      )}
    </div>
  )
}
