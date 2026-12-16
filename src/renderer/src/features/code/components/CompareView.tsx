import { useMemo, useState } from 'react'
import { ArrowLeftRight, Import } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { CodeEditor } from '@/components/editor/CodeEditor'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { useCode } from '../code-store'
import { diffJson, parseJsonLoose, type Json, type JsonDiff } from '@/lib/json-tools'
import { createLineDiff, detectLanguage } from '@/lib/langkit/langkit'
import { LanguageSelect } from './LanguageSelect'

type Mode = 'structural' | 'lines'

/** Comparação lado a lado. JSON pode ser comparado por chave; o resto, por linha. */
export function CompareView() {
  const { compareA, compareB, compareLang, setCompare, setCompareLang } = useCode()
  const [mode, setMode] = useState<Mode>('structural')
  const [ignoreWs, setIgnoreWs] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const lang = compareLang === 'auto' ? detectLanguage(compareA || compareB) : compareLang
  const structural = lang === 'json' && mode === 'structural'

  const result = useMemo(() => {
    if (!compareA.trim() && !compareB.trim()) return null
    if (structural) {
      const a = parseJsonLoose(compareA)
      const b = parseJsonLoose(compareB)
      if (!a.ok || !b.ok)
        return { error: [!a.ok && `A: ${a.error}`, !b.ok && `B: ${b.error}`].filter(Boolean).join(' · ') }
      return { diffs: diffJson(a.data, b.data) }
    }
    let a = compareA
    let b = compareB
    if (lang === 'json') {
      const pa = parseJsonLoose(a)
      const pb = parseJsonLoose(b)
      if (pa.ok && pb.ok) {
        a = JSON.stringify(pa.data, null, 2)
        b = JSON.stringify(pb.data, null, 2)
      }
    }
    return { lines: createLineDiff(a, b, lang, { ignoreWs }) }
  }, [compareA, compareB, lang, structural, ignoreWs])

  const importSide = async (side: 'a' | 'b') => {
    const [file] = await api.files.open()
    if (file) setCompare(side, file.content)
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
        <LanguageSelect value={compareLang} onChange={setCompareLang} detected={lang} />
        {lang === 'json' && (
          <div className="inline-flex overflow-hidden rounded-lg border border-line">
            {(['structural', 'lines'] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  'h-8 px-3 text-xs',
                  mode === m ? 'bg-surface-3 font-semibold' : 'text-ink-muted',
                )}
              >
                {m === 'structural' ? 'Por chave' : 'Por linha'}
              </button>
            ))}
          </div>
        )}
        {!structural && (
          <>
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              <input type="checkbox" checked={ignoreWs} onChange={(e) => setIgnoreWs(e.target.checked)} />{' '}
              Ignorar espaços
            </label>
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />{' '}
              Mostrar tudo
            </label>
          </>
        )}
        <span className="flex-1" />
        <Button
          icon={<ArrowLeftRight size={14} />}
          onClick={() => {
            setCompare('a', compareB)
            setCompare('b', compareA)
          }}
        >
          Trocar lados
        </Button>
      </div>
      <div className="grid min-h-0 flex-[1_1_40%] grid-cols-2 gap-px bg-line">
        {(['a', 'b'] as const).map((side) => (
          <div key={side} className="flex min-h-0 flex-col bg-bg">
            <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-xs text-ink-muted">
              <span>{side === 'a' ? 'Original (A)' : 'Novo (B)'}</span>
              <button
                type="button"
                onClick={() => void importSide(side)}
                className="flex items-center gap-1 hover:text-ink"
              >
                <Import size={12} /> Abrir arquivo
              </button>
            </div>
            <CodeEditor
              label={side === 'a' ? 'Texto A' : 'Texto B'}
              value={side === 'a' ? compareA : compareB}
              onChange={(v) => setCompare(side, v)}
              language={lang}
              placeholder="Cole aqui…"
              className="flex-1"
            />
          </div>
        ))}
      </div>
      <div className="min-h-0 flex-[1_1_45%] overflow-auto border-t border-line bg-surface-1">
        {!result && <p className="p-6 text-center text-ink-muted">Cole algo nos dois lados para comparar.</p>}
        {result && 'error' in result && <p className="p-4 text-danger">JSON inválido — {result.error}</p>}
        {result && 'diffs' in result && result.diffs && <StructuralDiff diffs={result.diffs} />}
        {result && 'lines' in result && result.lines && (
          <div className="p-2">
            <p className={cn('px-2 pb-2 text-xs', result.lines.identical ? 'text-ok' : 'text-ink-muted')}>
              {result.lines.identical
                ? 'Os dois lados são idênticos.'
                : `${result.lines.stats.added} adicionada(s), ${result.lines.stats.removed} removida(s), ${result.lines.stats.changed} alterada(s)`}
            </p>
            {!result.lines.identical && (
              // HTML gerado pelo langkit, com todo o texto escapado.
              <div dangerouslySetInnerHTML={{ __html: result.lines.html(showAll ? Infinity : 3) }} />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

const KIND = {
  added: { label: '+ adicionado', cls: 'text-ok' },
  removed: { label: '− removido', cls: 'text-danger' },
  changed: { label: '~ alterado', cls: 'text-warn' },
}

const short = (v: Json | undefined) => {
  const s = JSON.stringify(v)
  return s && s.length > 80 ? s.slice(0, 80) + '…' : s
}

function StructuralDiff({ diffs }: { diffs: JsonDiff[] }) {
  if (diffs.length === 0) return <p className="p-6 text-center text-ok">Os dois JSONs são idênticos.</p>
  return (
    <ul className="flex flex-col gap-1 p-3 font-mono text-xs">
      <li className="pb-1 font-sans text-ink-muted">{diffs.length} diferença(s)</li>
      {diffs.map((d, i) => (
        <li key={i} className="flex flex-wrap items-baseline gap-2 rounded-md bg-bg px-2.5 py-1.5">
          <span className={cn('w-24 flex-none font-sans font-semibold', KIND[d.kind].cls)}>
            {KIND[d.kind].label}
          </span>
          <span className="text-syn-key">{d.path || '(raiz)'}</span>
          {d.kind !== 'added' && (
            <span className="text-danger/90 line-through decoration-danger/40">{short(d.oldValue)}</span>
          )}
          {d.kind === 'changed' && <span className="text-ink-faint">→</span>}
          {d.kind !== 'removed' && <span className="text-ok">{short(d.newValue)}</span>}
        </li>
      ))}
    </ul>
  )
}
