import { useMemo, useRef, useState } from 'react'
import { Download, FileText, ImageOff, ListPlus, Loader2, Paperclip, Reply, StickyNote } from 'lucide-react'
import type { EmailMessage } from '@shared/email'
import { formatBytes } from '@shared/transfer'
import { useTasks } from '@/features/focus'
import { useNav } from '@/app/nav-store'
import { Button } from '@/components/ui/Button'
import { confirm } from '@/components/ui/dialogs'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { cleanEmailHtml, emailDocument, misleadingLink } from './email-html'
import { fullDate } from './email-dates'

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

export function MessageView({ message }: { message: EmailMessage }) {
  const [saving, setSaving] = useState<number | null>(null)
  const clean = useMemo(() => (message.html ? cleanEmailHtml(message.html) : null), [message.html])
  const sender = message.from.name || message.from.address || 'Remetente desconhecido'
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

  const createTask = () => {
    useTasks.getState().add(`Responder ${sender}: ${subject}`.slice(0, 200))
    toast.success('Tarefa criada no Foco')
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

  return (
    <article className="flex h-full min-w-0 flex-col" aria-label={subject}>
      <div className="flex flex-none flex-col gap-3 border-b border-line px-6 py-4">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" icon={<ListPlus size={13} />} onClick={createTask}>
            Criar tarefa
          </Button>
          <Button size="sm" icon={<StickyNote size={13} />} onClick={() => void saveNote()}>
            Salvar em Notas
          </Button>
          <span className="flex-1" />
          {message.from.address && (
            <Button size="sm" variant="ghost" icon={<Reply size={13} />} onClick={reply}>
              Responder no seu app de e-mail
            </Button>
          )}
        </div>
        <h2 className="text-lg font-semibold leading-snug [overflow-wrap:anywhere]">{subject}</h2>
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-9 w-9 flex-none items-center justify-center rounded-full bg-hue/15 text-[13px] font-semibold text-hue"
          >
            {sender.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-semibold">{sender}</div>
            <div className="truncate text-xs text-ink-muted" title={message.from.address}>
              {message.from.address}
            </div>
            {message.to.length > 0 && (
              <div
                className="truncate text-xs text-ink-muted"
                title={[...message.to, ...message.cc].join(', ')}
              >
                para {[...message.to, ...message.cc].join(', ')}
              </div>
            )}
          </div>
          <span className="flex-none text-xs text-ink-muted">{fullDate(message.date)}</span>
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
        {message.attachments.length > 0 && (
          <ul aria-label="Anexos" className="flex flex-wrap gap-2">
            {message.attachments.map((a) => (
              <li key={a.index}>
                <button
                  type="button"
                  disabled={saving !== null}
                  onClick={() => void saveAttachment(a.index)}
                  aria-label={`Salvar ${a.name}`}
                  className="flex max-w-[280px] items-center gap-2.5 rounded-lg border border-line bg-surface-1 px-3 py-2 text-left hover:border-ink-faint disabled:opacity-60"
                >
                  <FileText size={15} className="flex-none text-hue" />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px]">{a.name}</span>
                    <span className="block text-xs text-ink-muted">{formatBytes(a.size)}</span>
                  </span>
                  {saving === a.index ? (
                    <Loader2 size={14} className="flex-none animate-spin" />
                  ) : (
                    <Download size={14} className="flex-none text-ink-muted" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {clean ? (
        <HtmlBody html={clean.html} />
      ) : (
        <pre className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap px-6 py-5 font-sans text-[13.5px] leading-relaxed [overflow-wrap:anywhere]">
          {message.text.trim() || 'Mensagem sem texto.'}
        </pre>
      )}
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

export function AttachmentMark() {
  return <Paperclip size={12} aria-label="Com anexo" className="flex-none text-ink-muted" />
}
