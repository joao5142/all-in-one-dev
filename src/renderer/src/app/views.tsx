import { lazy, type ComponentType, type ReactNode } from 'react'
import { storesReady } from '@/lib/persist-storage'
import * as assistant from '@/features/assistant'
import * as focus from '@/features/focus'
import * as hours from '@/features/hours'
import type * as settings from '@/features/settings'
import { Home } from './Home'
import type { ToolId } from './tools'

/**
 * Raiz de composição do app: liga cada ferramenta à sua tela e diz quais
 * ferramentas têm uma seção nos Ajustes. As ferramentas não se conhecem; é
 * aqui que elas se encontram.
 */
// Cada tela vira um arquivo separado e só é baixada quando a ferramenta é aberta:
// o app abre com o Início e o resto vem sob demanda. A tela só aparece depois
// que o estado salvo dela (abas, nota aberta…) foi lido do disco.
function tool<P>(load: () => Promise<{ default: ComponentType<P> }>) {
  return lazy(() => load().then(async (m) => (await storesReady(), m)))
}
const Code = tool(() => import('@/features/code/view'))
const Xml = tool(() => import('@/features/xml/view'))
const Diagrams = tool(() => import('@/features/diagrams/view'))
const Notes = tool(() => import('@/features/notes/view'))
const Wiki = tool(() => import('@/features/wiki/view'))
const Docs = tool(() => import('@/features/docs/view'))
const Focus = tool(() => import('@/features/focus/view'))
const Proposals = tool(() => import('@/features/proposals/view'))
const Projects = tool(() => import('@/features/projects/view'))
const Http = tool(() => import('@/features/http/view'))
const Sql = tool(() => import('@/features/sql/view'))
const Hours = tool(() => import('@/features/hours/view'))
const Assistant = tool(() => import('@/features/assistant/view'))
const Settings = tool(() => import('@/features/settings/view'))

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
  focus: () => <Focus />,
  proposals: () => <Proposals />,
  projects: () => <Projects />,
  http: () => <Http />,
  sql: () => <Sql />,
  hours: () => <Hours />,
  assistant: () => <Assistant />,
  settings: () => <Settings panels={SETTINGS_PANELS} />,
}
