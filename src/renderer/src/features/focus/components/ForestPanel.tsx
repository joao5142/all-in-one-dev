import { computeStreak, todayStats } from '../lib/focus-logic'
import { useForest } from '../stores/forest-store'
import { TreeArt } from './TreeArt'

export function ForestPanel() {
  const entries = useForest((s) => s.entries)
  const trees = entries.filter((e) => e.kind === 'tree')
  const dead = entries.length - trees.length
  const totalMinutes = trees.reduce((sum, e) => sum + e.minutes, 0)
  const today = todayStats(entries)

  const stats = [
    ['Árvores', trees.length],
    ['Mortas', dead],
    ['Horas de foco', (totalMinutes / 60).toFixed(1)],
    ['Sequência', `${computeStreak(entries)} dias`],
    ['Hoje', `${today.trees} · ${today.minutes} min`],
  ] as const

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-surface-1 p-3">
            <div className="text-xs text-ink-muted">{label}</div>
            <div className="text-xl font-semibold">{value}</div>
          </div>
        ))}
      </div>
      {entries.length === 0 ? (
        <p className="py-10 text-center text-ink-muted">
          Complete uma sessão de foco para plantar sua primeira árvore.
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(72px,1fr))] gap-2">
          {[...entries].reverse().map((e, i) => (
            <li
              key={`${e.date}-${i}`}
              title={`${new Date(e.date).toLocaleString('pt-BR')} · ${e.minutes} min${e.task ? ` · ${e.task}` : ''}`}
              className="flex flex-col items-center rounded-lg border border-line bg-bg py-1"
            >
              <TreeArt
                stage={e.kind === 'dead' ? 2 : e.minutes >= 45 ? 4 : 3}
                dead={e.kind === 'dead'}
                size={52}
              />
              <span className="text-[11px] text-ink-muted">
                {new Date(e.date).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
