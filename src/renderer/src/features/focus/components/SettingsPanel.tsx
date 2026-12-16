import { useState } from 'react'
import { X } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { useForest } from '../stores/forest-store'
import { useFocusSettings, type FocusSettings } from '../stores/settings-store'

type NumberKey = 'focusMinutes' | 'shortBreakMinutes' | 'longBreakMinutes' | 'longBreakEvery'
type BoolKey = 'autoStartBreaks' | 'sound' | 'notify' | 'suggestHours'

const NUMBERS: Array<[NumberKey, string]> = [
  ['focusMinutes', 'Foco (min)'],
  ['shortBreakMinutes', 'Pausa curta (min)'],
  ['longBreakMinutes', 'Pausa longa (min)'],
  ['longBreakEvery', 'Pausa longa a cada N sessões'],
]
const BOOLS: Array<[BoolKey, string]> = [
  ['autoStartBreaks', 'Começar a pausa automaticamente'],
  ['sound', 'Som ao terminar'],
  ['notify', 'Notificação do sistema ao terminar'],
  ['suggestHours', 'Oferecer lançar o foco nas Horas'],
]

export function SettingsPanel() {
  const settings = useFocusSettings()
  const [site, setSite] = useState('')
  const update = (patch: Partial<FocusSettings>) => settings.set(patch)

  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-8">
      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-semibold text-ink-faint">Timer</h3>
        {NUMBERS.map(([key, label]) => (
          <label key={key} className="flex items-center justify-between gap-3">
            <span>{label}</span>
            <input
              type="number"
              min={1}
              max={180}
              value={settings[key]}
              onChange={(e) => update({ [key]: Math.max(1, Number(e.target.value) || 1) })}
              className="h-8 w-20 rounded-lg border border-line bg-bg px-2 text-right"
            />
          </label>
        ))}
        {BOOLS.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings[key]}
              onChange={(e) => update({ [key]: e.target.checked })}
              className="accent-[rgb(var(--accent))]"
            />
            {label}
          </label>
        ))}
        <label className="flex flex-col gap-1">
          <span>Frase do foco total</span>
          <input
            value={settings.quote}
            onChange={(e) => update({ quote: e.target.value })}
            className="h-8 rounded-lg border border-line bg-bg px-3"
          />
        </label>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-xs font-semibold text-ink-faint">Distrações para evitar</h3>
        <p className="text-xs text-ink-muted">Aparecem como lembrete no foco total.</p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const clean = site.trim()
            if (clean && !settings.blockedSites.includes(clean))
              update({ blockedSites: [...settings.blockedSites, clean] })
            setSite('')
          }}
        >
          <input
            value={site}
            onChange={(e) => setSite(e.target.value)}
            aria-label="Site ou app"
            placeholder="site.com ou app"
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-bg px-3"
          />
          <Button type="submit">Adicionar</Button>
        </form>
        <ul className="flex flex-wrap gap-2">
          {settings.blockedSites.map((s) => (
            <li key={s} className="flex items-center gap-1 rounded-full border border-line pl-3 pr-1">
              {s}
              <IconButton
                label={`Remover ${s}`}
                onClick={() => update({ blockedSites: settings.blockedSites.filter((x) => x !== s) })}
              >
                <X size={12} />
              </IconButton>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          <Button variant="ghost" onClick={() => settings.reset()}>
            Restaurar padrões
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              const ok = await confirm({
                title: 'Apagar a floresta?',
                message: 'Todas as árvores e a sequência serão zeradas.',
                confirmLabel: 'Apagar',
                danger: true,
              })
              if (ok) useForest.getState().clear()
            }}
          >
            Apagar floresta
          </Button>
        </div>
      </section>
    </div>
  )
}
