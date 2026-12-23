import { PageHeader } from '@/components/ui/PageHeader'
import { useToday } from '@/features/plan'
import { useNav } from '../nav-store'
import { Ask } from './Ask'
import { Now } from './Now'
import { Recents } from './Recents'
import { useWeekHours } from './useWeekHours'
import { Waiting } from './Waiting'
import { WeekStrip } from './WeekStrip'

const title = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
})

/** Início: o que fazer agora, o que está esperando em qualquer ferramenta e onde a pessoa parou. */
export function Home() {
  const active = useNav((s) => s.tool === 'home')
  const today = useToday()
  const week = useWeekHours(active, today)
  const text = title.format(new Date(today))
  return (
    <main className="flex h-full flex-col">
      <PageHeader title={text.charAt(0).toUpperCase() + text.slice(1)} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-8 px-10 py-7">
          <Now today={today} />
          <div className="grid gap-x-12 gap-y-8 min-[1080px]:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <Waiting active={active} today={today} week={week} />
            <Recents />
            <WeekStrip week={week} today={today} />
            <Ask />
          </div>
        </div>
      </div>
    </main>
  )
}
