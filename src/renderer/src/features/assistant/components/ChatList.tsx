import { ResizablePane } from '@/components/ui/ResizablePane'
import { Trash2 } from 'lucide-react'
import { IconButton } from '@/components/ui/Button'
import { SectionLabel } from '@/components/ui/Status'
import { cn } from '@/lib/cn'
import { relativeTime } from '@/lib/time'
import { useAssistant, type Chat } from '../assistant-store'

export function ChatList({ chats, currentId }: { chats: Chat[]; currentId: string | null }) {
  const { openChat, removeChat } = useAssistant.getState()
  return (
    <ResizablePane
      as="aside"
      id="assistant.chats"
      side="left"
      label="conversas"
      defaultSize={232}
      min={180}
      max={420}
      className="flex flex-col gap-0.5 overflow-y-auto border-r border-line px-3 py-4"
    >
      <SectionLabel className="px-2 pb-2">Conversas</SectionLabel>
      {chats.length === 0 && <p className="px-2 text-xs text-ink-faint">Nenhuma ainda.</p>}
      {chats.map((chat) => (
        <div
          key={chat.id}
          className={cn(
            'group flex items-center gap-1 rounded-lg pl-2',
            chat.id === currentId ? 'bg-surface-2' : 'hover:bg-surface-2/60',
          )}
        >
          <button type="button" onClick={() => openChat(chat.id)} className="min-w-0 flex-1 py-1.5 text-left">
            <div className={cn('truncate', chat.id === currentId ? 'font-semibold' : 'text-ink-muted')}>
              {chat.title}
            </div>
            <div className="text-xs text-ink-faint">{relativeTime(chat.updatedAt)}</div>
          </button>
          <IconButton
            label={`Excluir conversa ${chat.title}`}
            onClick={() => removeChat(chat.id)}
            className="opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
          >
            <Trash2 size={13} />
          </IconButton>
        </div>
      ))}
    </ResizablePane>
  )
}
