/** E-mail: ler várias contas por IMAP. Só leitura: o app não marca, move, apaga nem envia. */

export const EMAIL_PORT = 993
export const EMAIL_PAGE = 50

export type EmailProvider = 'imap' | 'gmail'

export interface EmailAccount {
  id: string
  provider: EmailProvider
  email: string
  /** Nome curto na lista ("Trabalho"). Vazio: mostra o endereço. */
  label: string
  host: string
  port: number
  /** Usuário do servidor, quando não é o próprio e-mail. */
  user: string
  hasPassword: boolean
}

export interface EmailAccountInput {
  id?: string
  provider: EmailProvider
  email: string
  label?: string
  host?: string
  port?: number
  user?: string
  /** Só quando muda. Vai para o cofre do sistema e não volta para a tela. */
  password?: string
}

export interface EmailHeader {
  accountId: string
  uid: number
  from: { name: string; address: string }
  subject: string
  /** ISO 8601. */
  date: string
  seen: boolean
  attachments: boolean
}

export interface EmailList {
  messages: EmailHeader[]
  /** Contas que não responderam, com o motivo. */
  errors: Array<{ accountId: string; message: string }>
  /** Não lidas por conta, na caixa de entrada inteira. */
  unread: Record<string, number>
  /** Há mensagens mais antigas em alguma conta. */
  more: boolean
}

export interface EmailAttachment {
  index: number
  name: string
  type: string
  size: number
}

export interface EmailMessage {
  accountId: string
  uid: number
  subject: string
  from: { name: string; address: string }
  to: string[]
  cc: string[]
  date: string
  /** HTML como chegou: a tela limpa antes de mostrar. */
  html: string | null
  text: string
  attachments: EmailAttachment[]
}

export interface EmailServerGuess {
  provider: EmailProvider | 'microsoft'
  host: string
}

/** Provedores conhecidos pelo domínio do endereço. */
const BY_DOMAIN: Array<[RegExp, EmailServerGuess]> = [
  [/^(gmail|googlemail)\.com$/, { provider: 'gmail', host: 'imap.gmail.com' }],
  [/^(outlook|hotmail|live|msn)\.[a-z.]+$/, { provider: 'microsoft', host: 'outlook.office365.com' }],
  [/^(icloud|me|mac)\.com$/, { provider: 'imap', host: 'imap.mail.me.com' }],
  [/^(yahoo|ymail)\.[a-z.]+$/, { provider: 'imap', host: 'imap.mail.yahoo.com' }],
]
/** Provedores conhecidos pelo servidor que recebe o e-mail do domínio (registro MX). */
const BY_MX: Array<[RegExp, EmailServerGuess]> = [
  [/\.google(mail)?\.com$/, { provider: 'gmail', host: 'imap.gmail.com' }],
  [/\.outlook\.com$/, { provider: 'microsoft', host: 'outlook.office365.com' }],
  [/\.hostinger\.com$/, { provider: 'imap', host: 'imap.hostinger.com' }],
  [/\.titan\.email$/, { provider: 'imap', host: 'imap.titan.email' }],
  [/\.zoho\.com$/, { provider: 'imap', host: 'imap.zoho.com' }],
]

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i

export const isEmailAddress = (v: string): boolean => /^[^\s@<>"',;:]{1,64}@[^\s@<>"',;:]{1,190}$/.test(v)

export function guessServer(email: string, mx: string[] = []): EmailServerGuess | null {
  if (!isEmailAddress(email)) return null
  const domain = email.split('@')[1]!.toLowerCase()
  const known = BY_DOMAIN.find(([re]) => re.test(domain))
  if (known) return known[1]
  for (const host of mx) {
    const found = BY_MX.find(([re]) => re.test(`.${host.toLowerCase().replace(/\.$/, '')}`))
    if (found) return found[1]
  }
  return HOST.test(domain) ? { provider: 'imap', host: `imap.${domain}` } : null
}

/** Confere e completa uma conta vinda da tela ou do disco. */
export function normalizeAccount(raw: unknown): Omit<EmailAccount, 'hasPassword'> | null {
  const r = raw as Partial<EmailAccount> | null
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !/^[\w-]{1,64}$/.test(r.id)) return null
  const email = typeof r.email === 'string' ? r.email.trim() : ''
  if (!isEmailAddress(email)) return null
  const provider: EmailProvider = r.provider === 'gmail' ? 'gmail' : 'imap'
  const host = provider === 'gmail' ? 'imap.gmail.com' : typeof r.host === 'string' ? r.host.trim() : ''
  if (!HOST.test(host)) return null
  const port = provider === 'gmail' ? EMAIL_PORT : Number(r.port ?? EMAIL_PORT)
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null
  const line = (v: unknown, max: number): string =>
    typeof v === 'string'
      ? v
          .replace(/\p{Cc}/gu, '')
          .trim()
          .slice(0, max)
      : ''
  return { id: r.id, provider, email, label: line(r.label, 60), host, port, user: line(r.user, 200) }
}

/** Chave de uma mensagem na lista (o uid só é único dentro da conta). */
export const messageKey = (m: { accountId: string; uid: number }): string => `${m.accountId}:${m.uid}`
