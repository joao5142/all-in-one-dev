import { useMemo, useRef, useState } from 'react'
import { CalendarDays, Download, FileText, ImageOff, Inbox, ListTodo, Loader2, NotebookPen, Reply } from 'lucide-react' // prettier-ignore
import type { EmailAccount, EmailMessage } from '@shared/email'
import { formatBytes } from '@shared/transfer'
import { useTasks } from '@/features/focus'
import { roomText, usePlan } from '@/features/plan'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { useContextMenu, type MenuEntry } from '@/components/ui/context-menu'
import { confirm } from '@/components/ui/dialogs'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { addDays, localDay, weekdayOf } from '@/lib/time'
import { toast } from '@/lib/toast'
import { AccountMark } from './AccountMark'
import { cleanEmailHtml, emailDocument, misleadingLink } from './email-html'
import { fullDate } from './email-dates'
import { senderName } from './email-logic'

async function openLink(href: string, text: string): Promise<void> {
  if (/^http:/i.test(href)) {
    toast.error('Este link não usa conexão segura (http), então o app não abre.')
    return
  }
  const tricky = misleadingLink(text, href)
  const ok = await confirm({
    title: tricky ? 'Cuidado: este link leva a outro site' : 'Abrir este link no navegador?',
    message: tricky ? `O texto mostra "${text.trim().slice(0, 80)}", mas o endereço é ${href}` : href,
    confirmLabel: 'Abrir',
    danger: tricky,
  })
  if (ok) window.open(href)
}

const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', timeZone: 'UTC' })

/** Dias oferecidos para a atividade: hoje, amanhã e a próxima segunda. */
function dayChoices(today: string): Array<{ day: string; label: string; where: string }> {
  const tomorrow = addDays(today, 1)
  const monday = addDays(today, (8 - weekdayOf(today)) % 7 || 7)
  return [
    { day: today, label: 'Hoje', where: 'hoje' },
    {
      day: tomorrow,
      label: `Amanhã, ${weekday.format(new Date(tomorrow)).replace('-feira', '')}`,
      where: 'amanhã',
    },
    ...(monday === tomorrow
      ? []
      : [{ day: monday, label: `Segunda, ${Number(monday.slice(8))}`, where: 'segunda' }]),
  ]
}

/** Texto da mensagem para uma nota ou tarefa. */
function plainText(message: EmailMessage): string {
  if (message.text.trim()) return message.text.trim()
  if (!message.html) return ''
  const doc = new DOMParser().parseFromString(cleanEmailHtml(message.html).html, 'text/html')
  doc.querySelectorAll('style').forEach((s) => s.remove())
  return (doc.body.textContent ?? '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim()
}

export function MessageView({
  message,
  account,
  notice,
}: {
  message: EmailMessage
  account: EmailAccount | undefined
  notice: boolean
}) {
  const [saving, setSaving] = useState<number | null>(null)
  const clean = useMemo(() => (message.html ? cleanEmailHtml(message.html) : null), [message.html])
  const sender = senderName(message.from)
  const subject = message.subject || '(sem assunto)'

  const saveAttachment = async (index: number) => {
    setSaving(index)
    try {
      const file = await api.email.saveAttachment(message.accountId, message.uid, index)
      if (file) toast.success('Anexo salvo')
    } catch (err) {
      toast.error(errorMessage(err))
    }
    setSaving(null)
  }

  const createTask = (day: string | undefined, where: string) => {
    const text = `${notice ? '' : 'Responder '}${sender}: ${subject}`.slice(0, 200)
    const id = useTasks
      .getState()
      .add(text, undefined, undefined, { day, mail: { accountId: message.accountId, uid: message.uid } })
    if (!id) return
    // Entra no fim da lista do dia, como as criadas no Plano.
    useTasks.getState().move(id, null)
    toast.action(where, 'Desfazer', () => useTasks.getState().remove(id))
  }

  const pickDay = (from: HTMLElement) => {
    const { tasks } = useTasks.getState()
    const { capacity } = usePlan.getState()
    const items: MenuEntry[] = dayChoices(localDay()).map(({ day, label, where }) => ({
      label,
      icon: <CalendarDays size={14} />,
      hint: roomText(day, tasks, capacity),
      onSelect: () => createTask(day, `Entrou no Plano de ${where}`),
    }))
    const r = from.getBoundingClientRect()
    useContextMenu.getState().show(r.left, r.bottom + 6, [
      ...items,
      'separator',
      {
        label: 'Sem dia ainda',
        icon: <Inbox size={14} />,
        hint: 'para encaixar',
        onSelect: () => createTask(undefined, 'Guardada no Plano, em Para encaixar'),
      },
    ])
  }

  const saveNote = async () => {
    try {
      const name = `${
        subject
          .replace(/[\\/:*?"<>|#^[\]]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 80) || 'E-mail'
      }.md`
      const body = `# ${subject}\n\nDe: ${sender} (${message.from.address})\nData: ${fullDate(message.date)}\n\n${plainText(message)}\n`
      const path = await api.library.create('notas', '', name, 'file', body)
      useNav.getState().openFile('notas', path)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const reply = () => {
    const re = /^re:/i.test(subject) ? subject : `Re: ${subject}`
    window.open(`mailto:${encodeURIComponent(message.from.address)}?subject=${encodeURIComponent(re)}`)
  }

  const everyone = [...message.to, ...message.cc]
  const recipients = `${everyone.slice(0, 3).join(', ')}${everyone.length > 3 ? ` e mais ${everyone.length - 3}` : ''}`
  return (
    <article className="flex h-full min-w-0 flex-col gap-4 px-6 pb-6 pt-5" aria-label={subject}>
      <div className="flex flex-none flex-wrap gap-2">
        <Button
          variant="primary"
          icon={<ListTodo size={14} />}
          aria-haspopup="menu"
          onClick={(e) => pickDay(e.currentTarget)}
        >
          Virar atividade
        </Button>
        <Button icon={<NotebookPen size={14} />} onClick={() => void saveNote()}>
          Salvar em Notas
        </Button>
        <span className="flex-1" />
        {message.from.address && !notice && (
          <Button
            variant="ghost"
            icon={<Reply size={14} />}
            title="Abre no seu app de e-mail"
            onClick={reply}
          >
            Responder
          </Button>
        )}
      </div>
      {/* O HTML dos e-mails é feito para fundo branco: a folha inteira fica clara junto com ele. */}
      <div
        data-theme={clean ? 'papel' : undefined}
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] border border-line bg-surface-1 text-ink shadow-xs"
      >
        <header className="flex flex-none flex-col gap-3 px-10 pb-5 pt-8">
          <h2 className="select-text text-[22px] font-semibold leading-tight [overflow-wrap:anywhere]">
            {subject}
          </h2>
          <div className="flex items-start gap-2 text-[13px] text-ink-muted">
            {account && <AccountMark account={account} size="sm" />}
            <span className="min-w-0 select-text [overflow-wrap:anywhere]">
              <span className="text-ink">{sender}</span>
              {message.from.name && ` (${message.from.address})`}
              <span className="block text-xs">
                {account && `Chegou em ${account.label || account.email} · `}
                <span className="whitespace-nowrap">{fullDate(message.date)}</span>
              </span>
              {everyone.length > 1 && (
                <span className="block text-xs" title={everyone.join(', ')}>
                  Para {recipients}
                </span>
              )}
            </span>
          </div>
          {clean && clean.blocked > 0 && (
            <p role="note" className="flex items-center gap-2 text-xs text-ink-muted">
              <ImageOff size={13} className="flex-none" />
              {clean.blocked === 1
                ? '1 imagem externa bloqueada. Ela avisaria'
                : `${clean.blocked} imagens externas bloqueadas. Elas avisariam`}{' '}
              o remetente de que você abriu.
            </p>
          )}
        </header>
        {clean ? (
          <HtmlBody html={clean.html} />
        ) : (
          <pre className="min-h-0 flex-1 select-text overflow-y-auto whitespace-pre-wrap px-10 pb-8 font-sans text-[15px] leading-[1.65] [overflow-wrap:anywhere]">
            {message.text.trim() || 'Mensagem sem texto.'}
          </pre>
        )}
        {message.attachments.length > 0 && (
          <ul
            aria-label="Anexos"
            className="flex max-h-[30%] flex-none flex-wrap gap-2 overflow-y-auto border-t border-line px-10 py-4"
          >
            {message.attachments.map((a) => (
              <li key={a.index}>
                <button
                  type="button"
                  disabled={saving !== null}
                  onClick={() => void saveAttachment(a.index)}
                  aria-label={`Salvar ${a.name}`}
                  className="flex h-[52px] max-w-[300px] items-center gap-3 rounded-[10px] border border-line bg-bg px-4 text-left hover:border-ink-faint disabled:opacity-60"
                >
                  <FileText size={20} className="flex-none text-ink-muted" />
                  <span className="min-w-0 pr-3">
                    <span className="block truncate text-[13px] font-medium">{a.name}</span>
                    <span className="block text-xs text-ink-muted">{formatBytes(a.size)}</span>
                  </span>
                  {saving === a.index ? (
                    <Loader2 size={15} className="flex-none animate-spin" />
                  ) : (
                    <Download size={15} className="flex-none text-ink-muted" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </article>
  )
}

/**
 * O HTML do e-mail num quadro isolado: sem script (o `sandbox` não libera) e com política própria.
 * `allow-same-origin` serve só para o app ouvir o clique nos links; quem abre é ele, com confirmação.
 */
function HtmlBody({ html }: { html: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const listen = () => {
    const doc = frame.current?.contentDocument
    if (!doc) return
    const follow = (e: Event) => {
      const link = (e.target as Element | null)?.closest?.('[data-href]')
      if (!link) return
      e.preventDefault()
      void openLink(link.getAttribute('data-href')!, link.textContent ?? '')
    }
    doc.addEventListener('click', follow)
    doc.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') follow(e)
    })
  }
  return (
    <iframe
      ref={frame}
      title="Conteúdo do e-mail"
      sandbox="allow-same-origin"
      referrerPolicy="no-referrer"
      srcDoc={emailDocument(html)}
      onLoad={listen}
      className="min-h-0 w-full flex-1 border-0 bg-white"
    />
  )
}
