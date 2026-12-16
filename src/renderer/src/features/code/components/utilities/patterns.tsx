import { useEffect, useMemo, useState } from 'react'
import { cn } from '@/lib/cn'
import { parseTimestamp, testRegex } from '../../utils/codecs'
import { describeCron, nextRuns, parseCron } from '../../utils/cron'
import { AREA, INPUT, attempt } from './shared'
import { Title, Output, Problem } from './controls'

export function RegexPanel() {
  const [pattern, setPattern] = useState('(\\d{2})/(\\d{2})/(\\d{4})')
  const [flags, setFlags] = useState('g')
  const [text, setText] = useState('Emitida em 15/12/2026, válida até 14/01/2027.')
  const result = useMemo(
    () => (pattern ? attempt(() => testRegex(pattern, flags, text)) : null),
    [pattern, flags, text],
  )
  return (
    <>
      <Title hint="Sintaxe do JavaScript. Mostra até 500 resultados.">Regex</Title>
      <div className="flex gap-2">
        <input
          aria-label="Expressão regular"
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          className={INPUT}
          spellCheck={false}
        />
        <input
          aria-label="Flags"
          value={flags}
          onChange={(e) => setFlags(e.target.value)}
          className={cn(INPUT, 'w-24')}
          placeholder="gim"
          spellCheck={false}
        />
      </div>
      <textarea
        aria-label="Texto para testar"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={AREA}
        spellCheck={false}
      />
      {result && !result.ok && <Problem>{result.error}</Problem>}
      {result?.ok && (
        <>
          <p className="text-xs text-ink-muted">{result.value.length} resultado(s)</p>
          <div className="flex flex-col gap-1">
            {result.value.slice(0, 100).map((m, i) => (
              <div
                key={i}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 rounded-lg border border-line bg-surface-1 px-3 py-1.5 font-mono text-[12.5px]"
              >
                <span className="text-ink-faint">{m.index}</span>
                <span className="break-all rounded-sm bg-hue/15 px-1">{m.text || '(vazio)'}</span>
                {m.groups.map((g) => (
                  <span key={g.name} className="text-ink-muted">
                    {g.name}: <span className="text-ink">{g.value ?? '—'}</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export function CronPanel() {
  const [expr, setExpr] = useState('0 9 * * 1-5')
  const result = useMemo(
    () =>
      expr.trim()
        ? attempt(() => {
            const cron = parseCron(expr)
            return { text: describeCron(cron), runs: nextRuns(cron, 5) }
          })
        : null,
    [expr],
  )
  return (
    <>
      <Title hint="5 campos: minuto, hora, dia do mês, mês, dia da semana. Horários no fuso deste computador.">
        Cron
      </Title>
      <input
        aria-label="Expressão cron"
        value={expr}
        onChange={(e) => setExpr(e.target.value)}
        className={cn(INPUT, 'text-base')}
        spellCheck={false}
      />
      <div className="flex flex-wrap gap-1.5">
        {['*/15 * * * *', '0 * * * *', '0 9 * * 1-5', '30 8 1 * *', '0 0 * * 0'].map((e) => (
          <button
            key={e}
            type="button"
            onClick={() => setExpr(e)}
            className="h-6 rounded-full border border-line px-2 font-mono text-xs text-ink-muted hover:border-ink-faint hover:text-ink"
          >
            {e}
          </button>
        ))}
      </div>
      {result && !result.ok && <Problem>{result.error}</Problem>}
      {result?.ok && (
        <>
          <p className="rounded-lg border border-hue/30 bg-hue/10 px-3 py-2.5 text-[15px] font-medium">
            {result.value.text}
          </p>
          <div>
            <div className="pb-1 text-xs font-semibold text-ink-faint">Próximas execuções</div>
            <ol className="flex flex-col gap-0.5 font-mono text-[13px]">
              {result.value.runs.map((d) => (
                <li key={d.getTime()}>
                  {d.toLocaleString('pt-BR', {
                    weekday: 'short',
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </li>
              ))}
              {result.value.runs.length === 0 && (
                <li className="text-ink-muted">Nenhuma nos próximos 5 anos.</li>
              )}
            </ol>
          </div>
        </>
      )}
    </>
  )
}

export function TimePanel() {
  const [text, setText] = useState('')
  const [tick, setTick] = useState(0)
  // Sem nada digitado, mostra "agora" e atualiza a cada segundo.
  useEffect(() => {
    if (text.trim()) return
    const id = window.setInterval(() => setTick((t) => t + 1), 1000)
    return () => window.clearInterval(id)
  }, [text])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => attempt(() => parseTimestamp(text)), [text, tick])
  return (
    <>
      <Title hint="Aceita segundos ou milissegundos desde 1970, data ISO ou dd/mm/aaaa hh:mm. Vazio mostra agora.">
        Timestamp
      </Title>
      <input
        aria-label="Data ou timestamp"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="1700000000 · 2026-12-15T10:30:00Z · 15/12/2026 07:30"
        className={INPUT}
        spellCheck={false}
      />
      {!result.ok && <Problem>{result.error}</Problem>}
      {result.ok && (
        <div className="grid grid-cols-2 gap-2">
          <Output label="Segundos (Unix)" value={String(result.value.seconds)} />
          <Output label="Milissegundos" value={String(result.value.millis)} />
          <Output label="ISO 8601 (UTC)" value={result.value.iso} />
          <Output label={`Horário local · ${result.value.relative}`} value={result.value.local} />
        </div>
      )}
    </>
  )
}
