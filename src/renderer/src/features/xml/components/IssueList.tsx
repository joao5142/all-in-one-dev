import { cn } from '@/lib/cn'
import type { ValidationResult } from '../lib/xml'

export function IssueList({ result }: { result: ValidationResult | null }) {
  if (!result) return <p className="p-6 text-center text-ink-muted">Nenhuma validação executada ainda.</p>
  const issues = [...result.errors, ...result.warnings]
  return (
    <div className="flex flex-col gap-2 p-4">
      <p className={cn('font-semibold', result.valid ? 'text-ok' : 'text-danger')}>
        {result.valid ? 'Nenhum erro encontrado' : `${result.errors.length} erro(s)`}
        {result.warnings.length > 0 && (
          <span className="font-normal text-warn"> · {result.warnings.length} aviso(s)</span>
        )}
        {result.ruleName && <span className="font-normal text-ink-muted"> · regras: {result.ruleName}</span>}
      </p>
      {issues.map((issue, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-lg border border-line bg-bg px-3 py-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'rounded-full border px-2 text-[11px]',
                issue.level === 'error' ? 'border-danger text-danger' : 'border-warn text-warn',
              )}
            >
              {issue.level === 'error' ? 'erro' : 'aviso'}
            </span>
            <span>{issue.message}</span>
          </div>
          {issue.location && (
            <span className="break-all font-mono text-xs text-ink-muted">{issue.location}</span>
          )}
        </div>
      ))}
    </div>
  )
}
