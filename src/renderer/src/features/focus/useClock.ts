import { useEffect, useState } from 'react'
import { selectRemaining, useTimer } from './stores/timer-store'

/** Segundos restantes do timer, atualizados a cada segundo enquanto ele roda. */
export function useRemaining(): number {
  const status = useTimer((s) => s.status)
  const endsAt = useTimer((s) => s.endsAt)
  const pausedRemaining = useTimer((s) => s.pausedRemaining)
  const duration = useTimer((s) => s.duration)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (status !== 'running') return
    setNow(Date.now())
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [status, endsAt])

  return selectRemaining({ status, endsAt, pausedRemaining, duration }, now)
}

/**
 * Motor do timer: montado uma vez no App, encerra a sessão quando o tempo acaba,
 * não importa qual ferramenta está aberta.
 */
export function TimerEngine() {
  const status = useTimer((s) => s.status)
  const endsAt = useTimer((s) => s.endsAt)

  useEffect(() => {
    if (status !== 'running' || endsAt === null) return
    const delay = Math.max(0, endsAt - Date.now())
    const id = window.setTimeout(() => useTimer.getState().finish(), delay)
    return () => window.clearTimeout(id)
  }, [status, endsAt])

  return null
}
