import { Suspense, useEffect, useState } from 'react'
import { ContextMenuHost } from '@/components/ui/ContextMenu'
import { DialogHost } from '@/components/ui/DialogHost'
import { Toaster } from '@/components/ui/Toaster'
import { api } from '@/lib/api'
import { FocusOverlay, TimerEngine, useTimer } from '@/features/focus'
import { FirstRunDialog } from '@/platform/library/FirstRunDialog'
import { useLibrary } from '@/platform/library/library-store'
import { startUpdates } from '@/platform/updates/updates-store'
import { startAppearance, useAppearance } from '@/platform/appearance/appearance-store'
import { applyWindowIcon } from '@/platform/appearance/brand-store'
import { CommandPalette } from './CommandPalette'
import { useNav } from './nav-store'
import { Rail } from './Rail'
import { ToolContext } from './tool-context'
import { isToolId, toolById, type ToolId } from './tools'
import { toolHueStyle } from './tool-hues'
import { useFocusToHours } from './focus-to-hours'
import { preloadViews, VIEWS } from './views'

export function App() {
  const tool = useNav((s) => s.tool)
  // Ferramentas já abertas continuam montadas (escondidas) para não perder o estado da tela.
  const [visited, setVisited] = useState<ToolId[]>([tool])

  useEffect(() => {
    setVisited((v) => (v.includes(tool) ? v : [...v, tool]))
  }, [tool])

  useAppEvents()
  useFocusToHours()

  return (
    <div className="flex h-full">
      <Rail />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1">
          {visited.map((id) => (
            <div
              key={id}
              data-tool={id}
              style={toolHueStyle(id)}
              className={id === tool ? 'h-full' : 'hidden'}
            >
              <ToolContext.Provider value={toolById(id)}>
                <Suspense fallback={<ToolLoading />}>{VIEWS[id]()}</Suspense>
              </ToolContext.Provider>
            </div>
          ))}
        </div>
      </div>
      <TimerEngine />
      <FocusOverlay />
      <FirstRunDialog />
      <CommandPalette />
      <DialogHost />
      <ContextMenuHost />
      <Toaster />
    </div>
  )
}

/** Liga a interface aos eventos do processo principal e aos atalhos globais da janela. */
function useAppEvents(): void {
  useEffect(() => startAppearance(), [])
  useEffect(() => applyWindowIcon(), [])
  useEffect(() => startUpdates(), [])
  // A ferramenta reaberta primeiro, as outras em seguida, em segundo plano.
  useEffect(() => preloadViews(() => [useNav.getState().tool]), [])
  useEffect(() => {
    void useLibrary.getState().loadInfo()
    const offLibrary = api.library.onChanged((area) => void useLibrary.getState().refresh(area))
    const offCommand = api.app.onCommand((cmd) => {
      const nav = useNav.getState()
      if (cmd.type === 'navigate' && isToolId(cmd.tool)) nav.go(cmd.tool)
      else if (cmd.type === 'command-palette') nav.setPalette(!nav.paletteOpen)
      else if (cmd.type === 'text-size') useAppearance.getState().stepTextScale(cmd.step)
      else if (cmd.type === 'quick-focus') {
        const timer = useTimer.getState()
        if (timer.status === 'idle') timer.start(cmd.minutes)
        nav.go('focus')
      }
    })
    // Atalhos também pela janela (funcionam mesmo com o menu oculto em alguns sistemas).
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      const nav = useNav.getState()
      if (e.key === ',') {
        e.preventDefault()
        nav.go('settings')
      } else if (e.key.toLowerCase() === 'k' && !e.shiftKey) {
        e.preventDefault()
        nav.setPalette(!nav.paletteOpen)
      }
    }
    window.addEventListener('keydown', onKey)
    if ('Notification' in window && Notification.permission === 'default')
      void Notification.requestPermission()
    return () => {
      offLibrary()
      offCommand()
      window.removeEventListener('keydown', onKey)
    }
  }, [])
}

/**
 * Enquanto a tela da ferramenta chega (só na primeira vez, e quase sempre já
 * pré-carregada). O texto só aparece se passar de um instante: carregamentos
 * rápidos não piscam "Abrindo…" na tela.
 */
function ToolLoading() {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), 400)
    return () => clearTimeout(t)
  }, [])
  return (
    <div role="status" className="flex h-full items-center justify-center text-sm text-ink-faint">
      {show ? 'Abrindo…' : null}
    </div>
  )
}
