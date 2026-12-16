import { useEffect } from 'react'
import { Button } from '@/components/ui/Button'
import { api } from '@/lib/api'
import { formatClock } from '@/lib/time'
import { treeStage } from '../lib/focus-logic'
import { useFocusSettings } from '../stores/settings-store'
import { useTasks } from '../stores/tasks-store'
import { useTimer } from '../stores/timer-store'
import { useRemaining } from '../useClock'
import { confirmGiveUp } from '../lib/give-up'
import { TreeArt } from './TreeArt'

/** Modo foco total: ocupa a tela inteira e coloca a janela em tela cheia. */
export function FocusOverlay() {
  const overlay = useTimer((s) => s.overlay)
  useEffect(() => {
    void api.window.setFullScreen(overlay)
  }, [overlay])
  if (!overlay) return null
  return <OverlayBody />
}

function OverlayBody() {
  const { status, duration, activeTaskId, pause, resume, setOverlay } = useTimer()
  const remaining = useRemaining()
  const task = useTasks((s) => s.tasks.find((t) => t.id === activeTaskId))
  const { blockedSites, quote } = useFocusSettings()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOverlay(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setOverlay])

  return (
    <div
      role="dialog"
      aria-label="Foco total"
      className="fixed inset-0 z-70 flex flex-col items-center justify-center gap-7 bg-bg p-6 text-center"
    >
      <span className="text-[13px] font-semibold tracking-wide text-tool-focus">Foco total</span>
      <TreeArt stage={treeStage(duration ? 1 - remaining / duration : 0)} size={150} />
      <div className="font-mono text-[120px] font-semibold leading-none tracking-tighter">
        {formatClock(remaining)}
      </div>
      <div>
        <div className="text-[13px] text-ink-muted">Tarefa atual</div>
        <div className="text-xl font-semibold">{task?.text ?? 'Sem tarefa definida'}</div>
      </div>
      <p className="text-base text-ink-muted">{quote}</p>
      {blockedSites.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-[13px] text-ink-muted">Evite agora:</span>
          {blockedSites.map((s) => (
            <span key={s} className="rounded-full border border-danger/70 px-2 text-xs text-danger">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        {status === 'running' ? (
          <Button variant="primary" onClick={pause}>
            Pausar
          </Button>
        ) : (
          <Button variant="primary" onClick={resume} disabled={status === 'idle'}>
            Continuar
          </Button>
        )}
        <Button onClick={() => setOverlay(false)}>Sair do foco total (Esc)</Button>
        <Button variant="ghost" onClick={() => void confirmGiveUp()}>
          Desistir
        </Button>
      </div>
    </div>
  )
}
