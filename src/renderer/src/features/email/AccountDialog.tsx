import { useState, type FormEvent } from 'react'
import { AtSign, Check, ExternalLink, Loader2, Lock, Mail, ShieldCheck, Trash2 } from 'lucide-react'
import { EMAIL_PORT, type EmailAccount, type EmailAccountInput, type EmailProvider } from '@shared/email'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { confirm } from '@/components/ui/dialogs'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { useEmailPrefs } from './email-prefs'

const INPUT =
  'h-9 w-full min-w-0 rounded-lg border border-line bg-bg px-3 text-[13px] text-ink placeholder:text-ink-faint'

type Check = { state: 'idle' | 'busy' } | { state: 'ok'; count: number } | { state: 'error'; message: string }

export function AccountDialog({
  account,
  onClose,
  onSaved,
}: {
  account: EmailAccount | null
  onClose: () => void
  onSaved: () => void
}) {
  const [provider, setProvider] = useState<EmailProvider>(account?.provider ?? 'imap')
  const [email, setEmail] = useState(account?.email ?? '')
  const [label, setLabel] = useState(account?.label ?? '')
  const [password, setPassword] = useState('')
  const [host, setHost] = useState(account?.provider === 'imap' ? account.host : '')
  const [port, setPort] = useState(String(account?.port ?? EMAIL_PORT))
  const [user, setUser] = useState(account?.user ?? '')
  const [microsoft, setMicrosoft] = useState(false)
  const [check, setCheck] = useState<Check>({ state: 'idle' })

  const changed = () => setCheck({ state: 'idle' })

  /** Ao sair do campo de e-mail: preenche o servidor se a pessoa ainda não preencheu. */
  const guess = async () => {
    if (account || !email.trim()) return
    const found = await api.email.guess(email.trim()).catch(() => null)
    setMicrosoft(found?.provider === 'microsoft')
    if (!found || found.provider === 'microsoft') return
    if (found.provider === 'gmail') setProvider('gmail')
    else if (!host.trim()) setHost(found.host)
  }

  const input = (): EmailAccountInput => ({
    ...(account ? { id: account.id } : {}),
    provider,
    email: email.trim(),
    label: label.trim(),
    host: host.trim(),
    port: Number(port),
    user: user.trim(),
    ...(password ? { password } : {}),
  })

  /** Sempre testa antes de guardar: conta que não conecta não entra na lista. */
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setCheck({ state: 'busy' })
    try {
      const count = await api.email.test(input())
      const { secure } = await api.email.save(input())
      setCheck({ state: 'ok', count })
      toast.success(
        secure
          ? `${email.trim()} conectado`
          : 'Conectado. Este computador não tem cofre de senhas, então ela vale até fechar o app.',
      )
      onSaved()
    } catch (err) {
      setCheck({ state: 'error', message: errorMessage(err) })
    }
  }

  const remove = async () => {
    if (!account) return
    const ok = await confirm({
      title: `Tirar ${account.email} do app?`,
      message: 'A senha guardada é apagada. Seus e-mails continuam no servidor.',
      confirmLabel: 'Tirar conta',
      danger: true,
    })
    if (!ok) return
    try {
      await api.email.remove(account.id)
      useEmailPrefs.getState().forget(account.id)
      onSaved()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const busy = check.state === 'busy'
  return (
    <Modal
      title={account ? 'Editar conta' : 'Adicionar conta de e-mail'}
      icon={<Mail size={18} />}
      onClose={onClose}
      width="max-w-xl"
      scroll
      footerStart={
        account && (
          <Button variant="ghost" icon={<Trash2 size={14} />} onClick={() => void remove()}>
            Tirar conta
          </Button>
        )
      }
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            type="submit"
            form="conta-email"
            disabled={busy || microsoft}
            icon={busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
          >
            {busy ? 'Conectando…' : account ? 'Testar e salvar' : 'Testar e adicionar'}
          </Button>
        </>
      }
    >
      <form
        id="conta-email"
        onSubmit={(e) => void submit(e)}
        onChange={changed}
        className="flex flex-col gap-4"
      >
        {!account && (
          <div role="radiogroup" aria-label="Provedor" className="grid grid-cols-2 gap-2.5">
            {(
              [
                ['imap', AtSign, 'Domínio próprio ou outro', 'Qualquer servidor com IMAP'],
                ['gmail', Lock, 'Gmail', 'Com senha de app'],
              ] as const
            ).map(([id, Icon, title, detail]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={provider === id}
                onClick={() => {
                  setProvider(id)
                  changed()
                }}
                className={cn(
                  'flex items-center gap-3 rounded-xl border p-3 text-left',
                  provider === id ? 'border-accent bg-surface-2' : 'border-line hover:border-ink-faint',
                )}
              >
                <Icon size={17} className={provider === id ? 'text-accent' : 'text-ink-muted'} />
                <span>
                  <span className="block text-[13px] font-semibold">{title}</span>
                  <span className="block text-xs text-ink-muted">{detail}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {provider === 'gmail' && (
          <div className="flex flex-col items-start gap-2 rounded-xl border border-line p-3.5 text-[13px]">
            <ol className="list-decimal pl-5 leading-relaxed text-ink-muted">
              <li>Ligue a verificação em duas etapas na sua conta Google.</li>
              <li>Crie uma senha de app. Ela serve só para este app e dá para cancelar quando quiser.</li>
              <li>Cole a senha abaixo.</li>
            </ol>
            <Button
              size="sm"
              icon={<ExternalLink size={13} />}
              onClick={() => void api.email.openAppPasswords()}
            >
              Abrir senhas de app no navegador
            </Button>
            <p className="text-xs text-ink-muted">
              Em conta de empresa, o administrador pode ter bloqueado esse tipo de senha.
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Field label="E-mail">
            <input
              type="email"
              required
              autoFocus={!account}
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                setMicrosoft(false)
              }}
              onBlur={() => void guess()}
              placeholder="voce@seudominio.com"
              className={INPUT}
            />
          </Field>
          <Field label={provider === 'gmail' ? 'Senha de app' : 'Senha'}>
            <input
              type="password"
              required={!account?.hasPassword}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={account?.hasPassword ? 'Guardada. Digite só para trocar' : ''}
              className={INPUT}
            />
          </Field>
        </div>
        {provider === 'imap' && (
          <div className="grid grid-cols-[1fr_90px] gap-3">
            <Field label="Servidor IMAP">
              <input
                required
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="imap.seudominio.com"
                className={INPUT}
              />
            </Field>
            <Field label="Porta">
              <input
                required
                inputMode="numeric"
                pattern="\d{1,5}"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className={INPUT}
              />
            </Field>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nome na lista (opcional)">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Trabalho"
              className={INPUT}
            />
          </Field>
          {provider === 'imap' && (
            <Field label="Usuário, se não for o e-mail">
              <input value={user} onChange={(e) => setUser(e.target.value)} className={INPUT} />
            </Field>
          )}
        </div>

        {microsoft && (
          <p role="alert" className="text-[13px] text-danger">
            Outlook, Hotmail e Microsoft 365 não aceitam mais senha em outros aplicativos. Eles ainda não
            funcionam aqui.
          </p>
        )}
        {check.state === 'error' && (
          <p role="alert" className="text-[13px] text-danger">
            {check.message}
          </p>
        )}
        <p className="flex gap-2 text-xs leading-relaxed text-ink-muted">
          <ShieldCheck size={14} className="mt-0.5 flex-none text-hue" />A senha fica no cofre do sistema e a
          conexão é sempre criptografada. O app só lê: não marca como lido, não move, não apaga e não envia. O
          assistente não tem acesso aos e-mails.
        </p>
      </form>
    </Modal>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs text-ink-muted">{label}</span>
      {children}
    </label>
  )
}
