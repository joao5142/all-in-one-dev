import { createElement, lazy, type ComponentType, type ReactNode } from 'react'
import { storesReady } from '@/lib/persist-storage'
import * as assistant from '@/features/assistant'
import * as focus from '@/features/focus'
import * as hours from '@/features/hours'
import type * as settings from '@/features/settings'
import { Home } from './home/Home'
import type { ToolId } from './tools'

/**
 * Raiz de composição do app: liga cada ferramenta à sua tela e diz quais
 * ferramentas têm uma seção nos Ajustes. As ferramentas não se conhecem; é
 * aqui que elas se encontram.
 */
// Cada tela vira um arquivo separado: o app abre com o Início e as outras telas são
// carregadas logo depois, em segundo plano (preloadViews). A tela só aparece depois
// que o estado salvo dela (abas, nota aberta…) foi lido do disco.
const loaders = new Map<ToolId, () => Promise<unknown>>()

function tool<P extends object>(id: ToolId, load: () => Promise<{ default: ComponentType<P> }>) {
  let pending: Promise<{ default: ComponentType<P> }> | null = null
  let loaded: ComponentType<P> | null = null
  // A mesma promessa serve ao pré-carregamento e à tela: o arquivo é lido uma vez só.
  const get = () =>
    (pending ??= load().then(async (m) => {
      await storesReady()
      loaded = m.default
      return m
    }))
  loaders.set(id, get)
  const Lazy = lazy(get) as unknown as ComponentType<P>
  // Já carregada: monta direto, sem passar pelo Suspense. (O React segura o "Abrindo…"
  // por pelo menos 300 ms sempre que uma tela suspende, mesmo que ela já esteja pronta.)
  return function ToolView(props: P) {
    return createElement(loaded ?? Lazy, props)
  }
}
const Code = tool('code', () => import('@/features/code/view'))
const Xml = tool('xml', () => import('@/features/xml/view'))
const Diagrams = tool('diagrams', () => import('@/features/diagrams/view'))
const Notes = tool('notes', () => import('@/features/notes/view'))
const Wiki = tool('wiki', () => import('@/features/wiki/view'))
const Docs = tool('docs', () => import('@/features/docs/view'))
const Plan = tool('plan', () => import('@/features/plan/view'))
const Focus = tool('focus', () => import('@/features/focus/view'))
const Proposals = tool('proposals', () => import('@/features/proposals/view'))
const Projects = tool('projects', () => import('@/features/projects/view'))
const Http = tool('http', () => import('@/features/http/view'))
const Sql = tool('sql', () => import('@/features/sql/view'))
const Email = tool('email', () => import('@/features/email/view'))
const Transfer = tool('transfer', () => import('@/features/transfer/view'))
const Hours = tool('hours', () => import('@/features/hours/view'))
const Assistant = tool('assistant', () => import('@/features/assistant/view'))
const Settings = tool('settings', () => import('@/features/settings/view'))

/**
 * Carrega as telas em segundo plano: a ferramenta aberta agora vem na hora; as outras,
 * uma por vez, quando a janela está ociosa. Assim, abrir uma ferramenta não mostra
 * "Abrindo…" — o arquivo dela já está pronto. Quem manda primeiro é a lista `first`.
 */
/**
 * Antes de desenhar a janela: espera o estado salvo e a tela da ferramenta que vai
 * reabrir, para ela já aparecer pronta (no máximo `limitMs`; depois desenha assim mesmo).
 */
export async function prepareStartupView(current: () => ToolId, limitMs = 1500): Promise<void> {
  const ready = storesReady().then(() => loaders.get(current())?.())
  await Promise.race([ready.catch(() => {}), new Promise((r) => setTimeout(r, limitMs))])
}

export function preloadViews(first: () => ToolId[]): () => void {
  let stopped = false
  let queue: ToolId[] = []
  const idle =
    typeof requestIdleCallback === 'function'
      ? (fn: () => void) => requestIdleCallback(fn, { timeout: 1500 })
      : (fn: () => void) => setTimeout(fn, 50)
  const next = (): void => {
    const id = queue.shift()
    if (stopped || !id) return
    void loaders.get(id)!()
      .catch(() => {})
      .finally(() => idle(next))
  }
  // Espera o estado salvo (qual ferramenta estava aberta) antes de decidir a ordem.
  void storesReady().then(() => {
    queue = [...new Set<ToolId>([...first(), ...loaders.keys()])].filter((id) => loaders.has(id))
    next()
  })
  return () => {
    stopped = true
  }
}

const SETTINGS_PANELS: settings.SettingsPanelDef[] = [
  {
    id: 'horas',
    label: 'Horas e relatório',
    description: 'Projetos, dados do PDF e a conexão com o Claude.',
    Panel: hours.SettingsPanel,
  },
  {
    id: 'assistente',
    label: 'Assistente',
    description: 'O que ele altera e lê, e por onde fala com o modelo.',
    Panel: assistant.SettingsPanel,
  },
  { id: 'foco', label: 'Foco', description: 'Timer, pausas e lembretes.', Panel: focus.SettingsPanel },
]

export const VIEWS: Record<ToolId, () => ReactNode> = {
  home: () => <Home />,
  code: () => <Code />,
  xml: () => <Xml />,
  diagrams: () => <Diagrams />,
  notes: () => <Notes />,
  wiki: () => <Wiki />,
  docs: () => <Docs />,
  plan: () => <Plan />,
  focus: () => <Focus />,
  proposals: () => <Proposals />,
  projects: () => <Projects />,
  http: () => <Http />,
  sql: () => <Sql />,
  transfer: () => <Transfer />,
  email: () => <Email />,
  hours: () => <Hours />,
  assistant: () => <Assistant />,
  settings: () => <Settings panels={SETTINGS_PANELS} />,
}
