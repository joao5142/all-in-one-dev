import { useState } from 'react'
import { ResizablePane } from '@/components/ui/ResizablePane'
import { useLayout, usePaneVisible } from '@/components/ui/layout-store'
import { PaneToggle } from '@/components/ui/PaneToggle'
import { useNav } from '@/app/nav-store'
import { useHotkey } from '@/lib/useHotkey'
import { Maximize2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { PageHeader } from '@/components/ui/PageHeader'
import { Tabs } from '@/components/ui/Tabs'
import { openSettings } from '@/app/settings-nav'
import { useTimer } from './stores/timer-store'
import { ForestPanel } from './components/ForestPanel'
import { TaskList } from './components/TaskList'
import { TimerPanel } from './components/TimerPanel'

type Tab = 'timer' | 'floresta'

/**
 * Foco: timer e números do dia no centro, tarefas ao lado. Os ajustes do timer ficam em Ajustes.
 * Ctrl+Shift+F começa, pausa ou retoma o foco, só com esta tela aberta (não é mais um atalho global).
 */
export function FocusTool() {
  const [tab, setTab] = useState<Tab>('timer')
  const mode = useTimer((s) => s.mode)
  const showTasks = usePaneVisible('focus.tasks')
  const isActive = useNav((s) => s.tool === 'focus')
  useHotkey('b', () => useLayout.getState().toggleHidden('focus.tasks'), isActive && tab === 'timer', true)
  useHotkey(
    'f',
    () => {
      const timer = useTimer.getState()
      if (timer.status === 'idle') timer.start()
      else if (timer.status === 'running') timer.pause()
      else timer.resume()
    },
    isActive,
    true,
  )
  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title="Foco"
        actions={
          <>
            {tab === 'timer' && (
              <PaneToggle id="focus.tasks" side="right" label="as tarefas" shortcut="Ctrl+Shift+B" />
            )}
            {mode === 'focus' && (
              <Button
                icon={<Maximize2 size={14} />}
                onClick={() => {
                  const timer = useTimer.getState()
                  if (timer.status === 'idle') timer.start()
                  timer.setOverlay(true)
                }}
              >
                Foco total
              </Button>
            )}
          </>
        }
        menu={[{ label: 'Ajustes do foco', onSelect: () => openSettings('foco') }]}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { id: 'timer', label: 'Timer' },
          { id: 'floresta', label: 'Floresta' },
        ]}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'timer' && (
          <div className="flex min-h-full">
            <div className="flex min-w-0 flex-1 justify-center px-7">
              <TimerPanel />
            </div>
            {showTasks && (
              <ResizablePane
                id="focus.tasks"
                side="right"
                label="tarefas"
                defaultSize={480}
                min={320}
                max={900}
                className="flex flex-col border-l border-line px-6 py-6 in-data-[theme='papel']:bg-surface-1"
              >
                <TaskList editable />
              </ResizablePane>
            )}
          </div>
        )}
        {tab === 'floresta' && (
          <div className="p-6">
            <ForestPanel />
          </div>
        )}
      </div>
    </div>
  )
}
