import { useEffect, useState, type DragEvent } from 'react'
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  File as FileIcon,
  FolderOpen,
  Lock,
  Plus,
  QrCode as QrIcon,
  ShieldAlert,
  Smartphone,
  X,
} from 'lucide-react'
import { formatBytes, type TransferItem, type TransferOffer, type TransferState } from '@shared/transfer'
import { useNav } from '@/app/nav-store'
import { Button, IconButton } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { PageHeader } from '@/components/ui/PageHeader'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { QrCode } from './QrCode'

const attempt = (task: Promise<unknown>) => task.catch((err) => toast.error(errorMessage(err)))

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function TransferTool() {
  const visible = useNav((s) => s.tool === 'transfer')
  const [state, setState] = useState<TransferState | null>(null)
  const [dragging, setDragging] = useState(false)
  const [starting, setStarting] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    void attempt(api.transfer.state().then(setState))
    return api.transfer.onChange(setState)
  }, [])

  const add = async (task: Promise<{ added: number; skipped: string[] }>) => {
    try {
      const { skipped } = await task
      if (skipped.length) toast.error(skipped.slice(0, 3).join(' · '))
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  // Colar arquivos copiados no Explorer, só com esta tela aberta.
  useEffect(() => {
    if (!visible) return
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) void add(api.transfer.drop(files))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [visible])

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const files = [...e.dataTransfer.files]
    if (files.length) void add(api.transfer.drop(files))
  }

  // O Windows pode ter acabado de perguntar sobre o firewall: ao voltar para o app, confere de novo.
  const barred = state?.active && (state.firewall === 'blocked' || state.firewall === 'strict')
  useEffect(() => {
    if (!barred) return
    const recheck = () => void api.transfer.checkFirewall()
    window.addEventListener('focus', recheck)
    return () => window.removeEventListener('focus', recheck)
  }, [barred])

  const start = async () => {
    setStarting(true)
    await attempt(api.transfer.start())
    setStarting(false)
  }

  const copy = async () => {
    await attempt(api.transfer.copyLink())
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  if (!state) return null
  const total = state.files.reduce((sum, f) => sum + f.size, 0)

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={onDrop}
    >
      <PageHeader
        title="Transferir"
        context={
          state.active && (
            <span role="status" className="flex items-center gap-2 text-[13px] text-ink-muted">
              <span
                className={cn('h-2 w-2 rounded-full', state.device ? 'bg-hue' : 'bg-ink-faint')}
                aria-hidden="true"
              />
              {state.device
                ? `${state.device} conectado`
                : state.reached
                  ? 'Um aparelho chegou, conectando'
                  : 'Esperando um aparelho'}
            </span>
          )
        }
        actions={
          state.active ? (
            <Button onClick={() => void attempt(api.transfer.stop())}>Encerrar link</Button>
          ) : (
            <Button
              variant="primary"
              icon={<QrIcon size={14} />}
              disabled={starting}
              onClick={() => void start()}
            >
              Abrir link
            </Button>
          )
        }
      />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
          {barred && !state.device && !state.reached && (
            <FirewallNotice strict={state.firewall === 'strict'} />
          )}
          {state.active && state.firewall === 'other' && !state.device && !state.reached && (
            <p className="flex items-start gap-2.5 rounded-xl border border-line p-4 text-xs leading-relaxed text-ink-muted">
              <ShieldAlert size={16} className="mt-0.5 flex-none text-warn" aria-hidden="true" />
              <span>
                Este computador também usa o firewall do {state.firewallOther || 'antivírus'}. Se o celular
                não conectar, abra o antivírus, marque esta rede como confiável (privada) e permita o All in
                One Dev nas regras de aplicativos.
              </span>
            </p>
          )}
          {state.active && state.url ? (
            <Connect state={state} url={state.url} copied={copied} onCopy={() => void copy()} />
          ) : (
            <section className="flex flex-col items-start gap-3 rounded-xl border border-line bg-surface-1 p-6">
              <h2 className="text-base font-semibold">Mande e receba arquivos pelo Wi-Fi</h2>
              <p className="max-w-[60ch] text-[13px] leading-relaxed text-ink-muted">
                Abra o link, aponte a câmera do celular para o QR code e pronto: os dois se conectam direto,
                sem instalar nada. Serve para outro computador também. Os dois precisam estar na mesma rede.
              </p>
              <Button
                variant="primary"
                icon={<QrIcon size={14} />}
                disabled={starting}
                onClick={() => void start()}
              >
                Abrir link
              </Button>
            </section>
          )}

          <section aria-label="Arquivos para enviar" className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold">Arquivos para enviar</h2>
              {state.files.length > 0 && (
                <span className="text-xs text-ink-muted">
                  {plural(state.files.length, 'arquivo', 'arquivos')} · {formatBytes(total)}
                </span>
              )}
              <span className="flex-1" />
              {state.files.length > 1 && (
                <Button variant="ghost" size="sm" onClick={() => void attempt(api.transfer.remove('*'))}>
                  Tirar todos
                </Button>
              )}
              <Button size="sm" icon={<Plus size={13} />} onClick={() => void add(api.transfer.pick())}>
                Adicionar
              </Button>
            </div>
            {state.files.length > 0 && (
              <ul className="overflow-hidden rounded-xl border border-line bg-surface-1">
                {state.files.map((f) => (
                  <li
                    key={f.id}
                    className="flex items-center gap-2.5 border-b border-line py-1.5 pl-3.5 pr-2 last:border-b-0"
                  >
                    <FileIcon size={15} className="flex-none text-ink-muted" />
                    <span className="min-w-0 flex-1 truncate text-[13px]" title={f.name}>
                      {f.name}
                    </span>
                    <span className="font-mono text-xs text-ink-muted">{formatBytes(f.size)}</span>
                    <IconButton
                      label={`Tirar ${f.name}`}
                      onClick={() => void attempt(api.transfer.remove(f.id))}
                    >
                      <X size={14} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
            <div
              className={cn(
                'rounded-xl border border-dashed px-4 py-5 text-center text-[13px] text-ink-muted',
                dragging ? 'border-hue bg-hue/10' : 'border-ink-faint',
              )}
            >
              Arraste arquivos para esta tela ou cole com Ctrl V
            </div>
          </section>
        </div>
        <History state={state} />
      </div>
      {state.offer && <OfferDialog offer={state.offer} />}
    </div>
  )
}

function Connect({
  state,
  url,
  copied,
  onCopy,
}: {
  state: TransferState
  url: string
  copied: boolean
  onCopy: () => void
}) {
  if (state.device)
    return (
      <section className="flex items-center gap-4 rounded-xl border border-hue/60 bg-surface-1 p-4">
        <span className="flex h-11 w-11 flex-none items-center justify-center rounded-xl bg-hue/15 text-hue">
          <Smartphone size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold">{state.device} conectado</h2>
          <p className="text-[13px] text-ink-muted">
            {state.files.length
              ? 'Os arquivos abaixo já aparecem na tela dele, com o botão Baixar.'
              : 'Adicione arquivos para eles aparecerem na tela dele, ou envie de lá para cá.'}
          </p>
        </div>
      </section>
    )
  return (
    <section className="flex flex-wrap items-center gap-x-8 gap-y-5 rounded-xl border border-line bg-surface-1 p-6">
      <QrCode value={url} label="QR code do link de transferência" />
      <div className="flex min-w-[260px] flex-1 flex-col gap-4">
        <Step n={1} title="Aponte a câmera do celular">
          Abre uma página no navegador. Não precisa instalar nada.
        </Step>
        <Step n={2} title="Permita o acesso à rede local, se ele perguntar">
          É assim que o celular acha este computador.
        </Step>
        <Step n={3} title="Baixe ou envie arquivos por lá">
          O que vier do celular só é gravado depois que você aceitar aqui.
        </Step>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button icon={copied ? <Check size={14} /> : <Copy size={14} />} onClick={onCopy}>
            {copied ? 'Copiado' : 'Copiar link'}
          </Button>
          {state.expiresAt && <Countdown until={state.expiresAt} />}
        </div>
        <p className="text-xs text-ink-muted">
          O link funciona como uma senha: mande só para quem deve receber os arquivos.
        </p>
      </div>
    </section>
  )
}

/** Sem isto, o celular tenta, o Windows descarta em silêncio e ninguém fica sabendo. */
function FirewallNotice({ strict }: { strict: boolean }) {
  const [busy, setBusy] = useState(false)
  const allow = async () => {
    setBusy(true)
    try {
      await api.transfer.allowFirewall()
      toast.success('Liberado. Tente de novo no celular.')
    } catch (err) {
      toast.error(errorMessage(err))
    }
    setBusy(false)
  }
  return (
    <section
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-warn/40 bg-warn/5 p-4"
    >
      <ShieldAlert size={20} className="flex-none text-warn" aria-hidden="true" />
      <div className="min-w-[260px] flex-1">
        <h2 className="text-[13px] font-semibold">O Firewall do Windows está barrando o celular</h2>
        <p className="text-xs leading-relaxed text-ink-muted">
          {strict
            ? 'Ele está recusando todas as conexões de entrada. Em Segurança do Windows, Firewall e proteção de rede, abra a rede ativa e desmarque a opção que bloqueia todas as conexões.'
            : 'O Windows vai pedir sua confirmação. A permissão vale só para este app e só para aparelhos da mesma rede.'}
        </p>
      </div>
      {!strict && (
        <Button variant="primary" disabled={busy} onClick={() => void allow()}>
          {busy ? 'Esperando o Windows' : 'Liberar'}
        </Button>
      )}
    </section>
  )
}

function Step({ n, title, children }: { n: number; title: string; children: string }) {
  return (
    <div className="flex gap-3">
      <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-surface-3 text-xs font-semibold">
        {n}
      </span>
      <div>
        <div className="text-[13px] font-medium">{title}</div>
        <div className="text-xs text-ink-muted">{children}</div>
      </div>
    </div>
  )
}

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [])
  const minutes = Math.max(1, Math.ceil((until - now) / 60_000))
  return <span className="text-xs text-ink-muted">Vale por mais {minutes} min</span>
}

function History({ state }: { state: TransferState }) {
  return (
    <aside
      aria-label="Transferências"
      className="flex w-[300px] flex-none flex-col gap-3 overflow-y-auto border-l border-line px-5 py-5"
    >
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">Transferências</h2>
        {state.items.some((i) => i.state !== 'active') && (
          <Button variant="ghost" size="sm" onClick={() => void attempt(api.transfer.clear())}>
            Limpar
          </Button>
        )}
      </div>
      {state.items.length === 0 ? (
        <p className="text-xs text-ink-muted">O que for enviado e recebido aparece aqui.</p>
      ) : (
        <ul className="flex flex-col">
          {state.items.map((item) => (
            <HistoryItem key={item.id} item={item} />
          ))}
        </ul>
      )}
      <span className="flex-1" />
      <Button icon={<FolderOpen size={14} />} onClick={() => void attempt(api.transfer.openFolder())}>
        Abrir pasta de recebidos
      </Button>
      <p className="truncate font-mono text-[11px] text-ink-muted" title={state.folder}>
        {state.folder}
      </p>
      <p className="flex gap-2 text-xs text-ink-muted">
        <Lock size={13} className="mt-0.5 flex-none text-hue" />
        Criptografado de um aparelho ao outro. Os arquivos não passam pela internet.
      </p>
    </aside>
  )
}

function HistoryItem({ item }: { item: TransferItem }) {
  const Icon = item.direction === 'in' ? ArrowDownToLine : ArrowUpFromLine
  const percent = item.size ? Math.min(100, Math.floor((item.done / item.size) * 100)) : 100
  return (
    <li className="flex gap-2.5 border-t border-line py-2.5 first:border-t-0">
      <Icon
        size={14}
        className={cn('mt-0.5 flex-none', item.state === 'failed' ? 'text-danger' : 'text-hue')}
        aria-label={item.direction === 'in' ? 'Recebido' : 'Enviado'}
      />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px]" title={item.name}>
          {item.name}
        </div>
        {item.state === 'active' ? (
          <>
            <div className="flex justify-between text-xs text-ink-muted">
              <span>{item.direction === 'in' ? 'Recebendo' : 'Enviando'}</span>
              <span className="font-mono">{percent}%</span>
            </div>
            <div
              role="progressbar"
              aria-label={item.name}
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3"
            >
              <div className="h-full rounded-full bg-hue" style={{ width: `${percent}%` }} />
            </div>
          </>
        ) : (
          <div className={cn('text-xs', item.state === 'failed' ? 'text-danger' : 'text-ink-muted')}>
            {item.state === 'failed'
              ? item.error
              : `${item.direction === 'in' ? 'Recebido' : 'Enviado'} · ${formatBytes(item.size)}`}
          </div>
        )}
      </div>
    </li>
  )
}

function OfferDialog({ offer }: { offer: TransferOffer }) {
  const answer = (accept: boolean) => void attempt(api.transfer.answer(offer.id, accept))
  const shown = offer.files.slice(0, 6)
  return (
    <Modal
      title={`${offer.device} quer enviar ${plural(offer.files.length, 'arquivo', 'arquivos')}`}
      subtitle={formatBytes(offer.total)}
      icon={<Smartphone size={18} />}
      onClose={() => answer(false)}
      scroll
      footer={
        <>
          <Button onClick={() => answer(false)}>Recusar</Button>
          <Button variant="primary" icon={<ArrowDownToLine size={14} />} onClick={() => answer(true)}>
            Receber
          </Button>
        </>
      }
    >
      <ul className="flex flex-col">
        {shown.map((f, i) => (
          <li key={i} className="flex items-center gap-2.5 border-t border-line py-2 first:border-t-0">
            <FileIcon size={14} className="flex-none text-ink-muted" />
            <span className="min-w-0 flex-1 truncate text-[13px]" title={f.name}>
              {f.name}
            </span>
            <span className="font-mono text-xs text-ink-muted">{formatBytes(f.size)}</span>
          </li>
        ))}
      </ul>
      {offer.files.length > shown.length && (
        <p className="pt-2 text-xs text-ink-muted">e mais {offer.files.length - shown.length}</p>
      )}
    </Modal>
  )
}
