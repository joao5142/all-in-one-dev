import { CalendarArrowUp, Inbox, Mail, Pencil, Play, Trash2 } from 'lucide-react'
import { useTasks, useTimer, type Task } from '@/features/focus'
import { useNav } from '@/app/nav-store'
import type { MenuEntry } from '@/components/ui/context-menu'
import { addDays } from '@/lib/time'
import { toast } from '@/lib/toast'
import { PARTS, nextWorkday, partOf, relativeDay } from './plan-logic'

/** Tira a tarefa, com um Desfazer que a devolve no mesmo lugar. */
export function removeTask(task: Task): void {
  const before = useTasks.getState().tasks
  const index = before.findIndex((t) => t.id === task.id)
  useTasks.getState().remove(task.id)
  toast.action(`"${task.text.slice(0, 60)}" excluída`, 'Desfazer', () => {
    const tasks = [...useTasks.getState().tasks]
    if (tasks.some((t) => t.id === task.id)) return
    tasks.splice(index, 0, task)
    useTasks.setState({ tasks })
  })
}

/** Volta à mensagem de onde a atividade veio. */
export function openTaskMail(task: Task): void {
  if (task.mail) useNav.getState().openMail(task.mail.accountId, task.mail.uid)
}

/** O menu de uma atividade: tudo o que arrastar faz, também por teclado. */
export function taskMenu(task: Task, today: string, edit: (task: Task) => void): MenuEntry[] {
  const { update } = useTasks.getState()
  const days = [...new Set([today, addDays(today, 1), nextWorkday(today)])].filter((d) => d !== task.day)
  const label = (d: string) => {
    const text = relativeDay(d, today)
    return `Passar para ${text}`
  }
  return [
    { label: 'Editar…', icon: <Pencil size={14} />, onSelect: () => edit(task) },
    ...(task.mail
      ? [{ label: 'Abrir o e-mail', icon: <Mail size={14} />, onSelect: () => openTaskMail(task) }]
      : []),
    ...(task.done
      ? []
      : ([
          {
            label: 'Focar nesta',
            icon: <Play size={14} />,
            onSelect: () => useTimer.getState().setActiveTask(task.id),
          },
          'separator',
          ...days.map((d) => ({
            label: label(d),
            icon: <CalendarArrowUp size={14} />,
            onSelect: () => update(task.id, { day: d }),
          })),
          ...(task.day
            ? [
                {
                  label: 'Tirar do dia',
                  icon: <Inbox size={14} />,
                  onSelect: () => update(task.id, { day: undefined }),
                },
              ]
            : []),
        ] as MenuEntry[])),
    ...(task.day
      ? ([
          'separator',
          ...PARTS.filter((p) => p.id !== partOf(task)).map((p) => ({
            label: p.id === 'spare' ? p.label : `Mover para a ${p.label.toLowerCase()}`,
            onSelect: () => update(task.id, { part: p.id }),
          })),
        ] as MenuEntry[])
      : []),
    'separator',
    { label: 'Excluir', icon: <Trash2 size={14} />, danger: true, onSelect: () => removeTask(task) },
  ]
}
