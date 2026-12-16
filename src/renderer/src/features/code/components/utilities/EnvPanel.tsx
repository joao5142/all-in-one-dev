import { useMemo, useState } from 'react'
import { cn } from '@/lib/cn'
import { compareEnv } from '../../utils/codecs'
import { AREA } from './shared'
import { Title } from './controls'

export function EnvPanel() {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const diff = useMemo(() => (a.trim() || b.trim() ? compareEnv(a, b) : null), [a, b])
  const Group = ({ title, items, tone }: { title: string; items: string[]; tone: string }) =>
    items.length === 0 ? null : (
      <div>
        <div className={cn('pb-1 text-xs font-semibold', tone)}>
          {title} · {items.length}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {items.map((k) => (
            <code
              key={k}
              className="rounded-md border border-line bg-surface-1 px-2 py-0.5 font-mono text-xs"
            >
              {k}
            </code>
          ))}
        </div>
      </div>
    )
  return (
    <>
      <Title hint="Compara só os nomes das variáveis. Os valores não aparecem no resultado e nada do que você colar é salvo.">
        Comparar .env
      </Title>
      <div className="grid grid-cols-2 gap-3">
        <textarea
          aria-label=".env A"
          value={a}
          onChange={(e) => setA(e.target.value)}
          placeholder="Cole o primeiro .env (ex.: .env.example)"
          className={cn(AREA, 'min-h-[180px]')}
          spellCheck={false}
        />
        <textarea
          aria-label=".env B"
          value={b}
          onChange={(e) => setB(e.target.value)}
          placeholder="Cole o segundo .env (ex.: o de produção)"
          className={cn(AREA, 'min-h-[180px]')}
          spellCheck={false}
        />
      </div>
      {diff && (
        <div className="flex flex-col gap-3">
          <Group title="Só no primeiro" items={diff.onlyA} tone="text-warn" />
          <Group title="Só no segundo" items={diff.onlyB} tone="text-warn" />
          <Group title="Nos dois, com valor diferente" items={diff.different} tone="text-ink-muted" />
          <Group title="Iguais" items={diff.same} tone="text-ok" />
        </div>
      )}
    </>
  )
}
