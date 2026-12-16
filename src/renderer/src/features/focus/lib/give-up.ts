import { confirm } from '@/components/ui/dialogs'
import { useTimer } from '../stores/timer-store'

/** Pergunta antes de desistir (a árvore morre); pausas são puladas sem perguntar. */
export async function confirmGiveUp(): Promise<void> {
  const timer = useTimer.getState()
  if (timer.mode === 'focus') {
    const ok = await confirm({
      title: 'Desistir da sessão?',
      message: 'Sua árvore vai morrer e a sessão não conta.',
      confirmLabel: 'Desistir',
      danger: true,
    })
    if (!ok) return
  }
  useTimer.getState().giveUp()
}
