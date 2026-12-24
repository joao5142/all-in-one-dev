import { useEffect, useRef, type ComponentType, type ReactNode } from 'react'
import { FolderCog, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Kbd } from '@/components/ui/Kbd'
import { PageHeader } from '@/components/ui/PageHeader'
import { Status } from '@/components/ui/Status'
import { useNav } from '@/app/nav-store'
import { TOOLS } from '@/app/tools'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/time'
import { SettingRow } from '@/components/ui/SettingRow'
import { useLibrary } from '@/platform/library/library-store'
import {
  TEXT_SCALES,
  THEMES,
  nearestTextScale,
  useAppearance,
  type ThemeInfo,
} from '@/platform/appearance/appearance-store'
import { useSettingsNav, type SettingsSection } from '@/app/settings-nav'
import { MenuSettings } from './MenuSettings'
import { LogoSettings } from './LogoSettings'
import { UpdatesSettings } from './UpdatesSettings'

/** Seção de Ajustes que outra ferramenta oferece (ligada em app/views.tsx). */
export interface SettingsPanelDef {
  id: SettingsSection
  label: string
  description: string
  Panel: ComponentType
}

type SectionInfo = Omit<SettingsPanelDef, 'Panel'>

/** Seções do próprio app; as das ferramentas entram entre a biblioteca e os atalhos. */
const OWN_TOP: SectionInfo[] = [
  {
    id: 'aparencia',
    label: 'Aparência',
    description: 'Tema (só as cores) e tamanho do texto.',
  },
  { id: 'menu', label: 'Menu', description: 'Ordem, grupos e o que aparece.' },
  { id: 'biblioteca', label: 'Biblioteca e backup', description: 'Onde ficam suas notas, horas e arquivos.' },
]
const OWN_BOTTOM: SectionInfo[] = [
  { id: 'atualizacoes', label: 'Atualizações', description: 'Versão instalada e versões novas.' },
  { id: 'atalhos', label: 'Atalhos', description: 'Para ir de uma tela a outra sem o mouse.' },
]

/** Ajustes: tudo o que antes ficava espalhado pelas telas de trabalho. */
export function SettingsTool({ panels }: { panels: SettingsPanelDef[] }) {
  const sections: SectionInfo[] = [...OWN_TOP, ...panels, ...OWN_BOTTOM]
  const scroller = useRef<HTMLDivElement>(null)
  const target = useSettingsNav((s) => s.target)
  const active = useNav((s) => s.tool === 'settings')

  // Outra tela pediu uma seção (ex.: "Ajustes do assistente"): rola até ela.
  useEffect(() => {
    if (!target || !active) return
    requestAnimationFrame(() =>
      document
        .getElementById(`ajustes-${target.section}`)
        ?.scrollIntoView({ block: 'start', behavior: 'smooth' }),
    )
  }, [target, active])

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Ajustes" />
      <div className="flex min-h-0 flex-1">
        <nav
          aria-label="Seções dos ajustes"
          className="flex w-[208px] flex-none flex-col gap-0.5 border-r border-line px-3 py-4"
        >
          {sections.map((s) => (
            <a
              key={s.id}
              href={`#ajustes-${s.id}`}
              onClick={(e) => {
                e.preventDefault()
                document
                  .getElementById(`ajustes-${s.id}`)
                  ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
              }}
              className="rounded-lg px-3 py-1.5 text-ink-muted hover:bg-surface-2/60 hover:text-ink"
            >
              {s.label}
            </a>
          ))}
        </nav>
        <div ref={scroller} className="min-w-0 flex-1 overflow-y-auto px-8 pb-16">
          <div className="max-w-[960px]">
            <Section info={sections[0]!}>
              <Appearance />
            </Section>
            <Section info={sections[1]!}>
              <MenuSettings />
            </Section>
            <Section info={sections[2]!}>
              <Library />
            </Section>
            {panels.map(({ Panel, ...info }) => (
              <Section key={info.id} info={info}>
                <Panel />
              </Section>
            ))}
            <Section info={OWN_BOTTOM[0]!}>
              <UpdatesSettings />
            </Section>
            <Section info={OWN_BOTTOM[1]!}>
              <Shortcuts />
            </Section>
          </div>
        </div>
      </div>
    </div>
  )
}

function Section({ info, children }: { info: SectionInfo; children: ReactNode }) {
  const { id } = info
  return (
    <section
      id={`ajustes-${id}`}
      className="flex scroll-mt-4 flex-wrap gap-x-8 gap-y-4 border-b border-line py-7"
    >
      <div className="w-[220px] flex-none">
        <h2 className="font-semibold">{info.label}</h2>
        <p className="mt-0.5 text-xs text-ink-muted">{info.description}</p>
      </div>
      <div className="min-w-[300px] flex-1">{children}</div>
    </section>
  )
}

function Appearance() {
  const theme = useAppearance((s) => s.theme)
  const followSystem = useAppearance((s) => s.followSystem)
  const { setTheme, setFollowSystem } = useAppearance.getState()
  return (
    <div className="flex flex-col gap-4">
      <div
        role="radiogroup"
        aria-label="Tema"
        className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3"
      >
        {THEMES.map((t) => (
          <ThemeCard key={t.id} theme={t} selected={theme === t.id} onSelect={() => setTheme(t.id)} />
        ))}
      </div>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          checked={followSystem}
          onChange={(e) => setFollowSystem(e.target.checked)}
          className="accent-[rgb(var(--accent))]"
        />
        Seguir o sistema: Papel de dia, e o tema escuro escolhido à noite
      </label>
      <TextSize />
      <LogoSettings />
    </div>
  )
}

const percent = (scale: number): string => `${Math.round(scale * 100)}%`

/**
 * Tamanho do texto: aumenta ou diminui tudo na janela (texto, ícones e espaços), como o zoom do navegador.
 * São botões de tamanho fixo, sem barra de arrastar: com zoom, a barra muda de lugar embaixo do mouse
 * enquanto se arrasta e a tela fica tremendo.
 */
function TextSize() {
  const scale = useAppearance((s) => s.textScale)
  const { setTextScale, stepTextScale } = useAppearance.getState()
  const current = nearestTextScale(scale)
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      <span id="text-size-label" className="font-medium">
        Tamanho do texto
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          aria-label="Diminuir texto"
          disabled={current <= TEXT_SCALES[0]}
          onClick={() => stepTextScale(-1)}
        >
          A−
        </Button>
        <div
          role="radiogroup"
          aria-labelledby="text-size-label"
          className="flex min-w-0 overflow-hidden rounded-lg border border-line"
        >
          {TEXT_SCALES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === current}
              onClick={() => setTextScale(s)}
              className={cn(
                'h-7 min-w-[38px] flex-1 px-1 font-mono text-xs tabular-nums xl:min-w-[46px]',
                s === current
                  ? 'bg-accent font-semibold text-on-accent'
                  : 'text-ink-muted hover:bg-surface-2 hover:text-ink',
              )}
            >
              {percent(s)}
            </button>
          ))}
        </div>
        <Button
          size="sm"
          aria-label="Aumentar texto"
          disabled={current >= TEXT_SCALES[TEXT_SCALES.length - 1]}
          onClick={() => stepTextScale(1)}
        >
          A+
        </Button>
      </div>
      <p className="text-xs text-ink-muted">
        Muda o tamanho de tudo na janela. Atalhos: Ctrl + = aumenta, Ctrl + − diminui, Ctrl + Shift + 0 volta
        a 100%. O PDF não muda.
      </p>
    </div>
  )
}

/** Miniatura do tema, desenhada com as cores dele mesmo (`data-theme` no próprio cartão). */
function ThemeCard({
  theme,
  selected,
  onSelect,
}: {
  theme: ThemeInfo
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'overflow-hidden rounded-xl border-2 text-left',
        selected ? 'border-accent' : 'border-line hover:border-ink-faint',
      )}
    >
      <div data-theme={theme.id} className="flex h-[88px] bg-bg">
        <div className="w-[34%] border-r border-line bg-surface-1 p-2">
          <div className="mb-1.5 h-1.5 w-3/4 rounded-sm bg-ink-faint" />
          <div className="h-4 rounded-sm bg-surface-2" />
        </div>
        <div className="flex flex-1 flex-col gap-2 p-3">
          <div className="h-2 w-3/5 rounded-sm bg-ink" />
          <div className="h-2 w-4/5 rounded-sm bg-ink-muted" />
          <div className="mt-auto h-4 w-12 rounded-sm bg-accent" />
        </div>
      </div>
      <div className="flex items-baseline justify-between gap-2 px-3 py-2">
        <span className={selected ? 'font-semibold' : undefined}>{theme.label}</span>
        {selected && <span className="text-xs text-accent">em uso</span>}
      </div>
      <p className="px-3 pb-2.5 text-xs text-ink-muted">{theme.description}</p>
    </button>
  )
}

function Library() {
  const info = useLibrary((s) => s.info)
  const { chooseRoot, chooseBackup, runBackup, disableBackup } = useLibrary.getState()
  if (!info) return <p className="text-ink-muted">Carregando…</p>
  const { backup } = info
  return (
    <div className="flex flex-col gap-3">
      <SettingRow
        label="Pasta"
        action={
          <Button size="sm" icon={<FolderCog size={13} />} onClick={() => void chooseRoot()}>
            Trocar
          </Button>
        }
      >
        <span className="break-all font-mono text-xs">{info.root}</span>
      </SettingRow>
      <SettingRow
        label="Cópia de segurança"
        action={
          backup.dir ? (
            <div className="flex gap-2">
              <Button size="sm" icon={<RefreshCw size={12} />} onClick={() => void runBackup()}>
                Fazer agora
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void chooseBackup()}>
                Trocar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void disableBackup()}>
                Desligar
              </Button>
            </div>
          ) : (
            <Button size="sm" onClick={() => void chooseBackup()}>
              Escolher pasta
            </Button>
          )
        }
      >
        {backup.dir ? (
          <span className="break-all font-mono text-xs">{backup.dir}</span>
        ) : (
          <span className="text-ink-muted">desligada</span>
        )}
      </SettingRow>
      {backup.dir && (
        <div className="pl-[156px]">
          {backup.lastError ? (
            <Status tone="danger">último backup falhou: {backup.lastError}</Status>
          ) : backup.lastAt ? (
            <Status tone="ok">
              último backup {relativeTime(backup.lastAt)} · {backup.lastCopied}{' '}
              {backup.lastCopied === 1 ? 'arquivo novo' : 'arquivos novos'}
            </Status>
          ) : (
            <Status tone="muted">automático a cada 10 min e ao fechar</Status>
          )}
        </div>
      )}
    </div>
  )
}

function Shortcuts() {
  const rows: Array<[string, string]> = [
    ...TOOLS.filter((t) => t.shortcut).map((t): [string, string] => [t.label, t.shortcut]),
    ['Buscar ou ir para', 'Ctrl+K'],
    ['Começar ou pausar o foco (na tela Foco)', 'Ctrl+Shift+F'],
  ]
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-x-8">
      {rows.map(([label, keys]) => (
        <li key={label} className="flex min-h-[36px] items-center justify-between border-b border-line">
          <span>{label}</span>
          <Kbd>{keys}</Kbd>
        </li>
      ))}
    </ul>
  )
}
