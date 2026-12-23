import { Check } from 'lucide-react'
import { useTasks, type Task } from '@/features/focus'
import { cn } from '@/lib/cn'

export function TaskCheck({ task, large }: { task: Task; large?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={task.done}
      aria-label={`Concluir "${task.text}"`}
      onClick={() => useTasks.getState().toggle(task.id)}
      className={cn(
        'mt-0.5 flex flex-none items-center justify-center rounded border-[1.5px] transition-colors',
        large ? 'h-[18px] w-[18px]' : 'h-4 w-4',
        'border-[var(--front)]',
        task.done ? 'bg-[var(--front)] text-bg' : 'bg-surface-1 hover:bg-[var(--front-bg)]',
      )}
    >
      {task.done && <Check size={large ? 13 : 11} strokeWidth={3} />}
    </button>
  )
}
