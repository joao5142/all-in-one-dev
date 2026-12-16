import { LANGS, langLabel } from '@/lib/langkit/langkit'
import type { LangMode } from '../code-store'

export function LanguageSelect({
  value,
  onChange,
  detected,
}: {
  value: LangMode
  onChange: (m: LangMode) => void
  detected: string
}) {
  return (
    <label className="flex items-center">
      <span className="sr-only">Linguagem</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as LangMode)}
        className="h-8 rounded-lg border border-line bg-surface-1 px-2.5 text-[13px] font-medium text-ink hover:border-ink-faint"
      >
        <option value="auto">Automática ({langLabel(detected)})</option>
        {LANGS.map((l) => (
          <option key={l.id} value={l.id}>
            {l.label}
          </option>
        ))}
      </select>
    </label>
  )
}
