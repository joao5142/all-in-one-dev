import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Ban,
  Check,
  ChevronDown,
  ClipboardPaste,
  Columns3,
  Database,
  Eye,
  FileKey,
  FileText,
  KeyRound,
  Lock,
  Plug,
  Search,
  ShieldCheck,
  Trash2,
  Undo2,
  WandSparkles,
  X,
} from 'lucide-react'
import {
  DEFAULT_MASKS,
  agentReadsData,
  DEFAULT_PORT,
  ENGINE_LABEL,
  ENV_LABEL,
  SQL_ENVS,
  databaseLabel,
  defaultsFor,
  isSqlitePath,
  parseConnectionUrl,
  type AgentAccess,
  type SqlConnection,
  type SqlConnectionInput,
  type SqlEngine,
  type SqlEnv,
} from '@shared/sql'
import { isLoopbackHost } from '@shared/net'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { api } from '@/lib/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { useSql } from '../sql-store'
import { ENGINE_CARDS, ENV_DOT, OTHER_DATABASES } from '../sql-ui'

const FIELD =
  'h-9 w-full min-w-0 rounded-[9px] border border-line bg-surface-1 px-3 text-[13px] outline-hidden placeholder:text-ink-faint focus:border-hue'

/** Quantas máscaras aparecem antes do "+N padrões". */
const MASKS_SHOWN = 6

const AGENT_CARDS: { id: AgentAccess; title: string; desc: string; icon: ReactNode }[] = [
  { id: 'none', title: 'Nada', desc: 'O agente não usa esta conexão.', icon: <Ban size={16} /> },
  {
    id: 'schema',
    title: 'Só o schema',
    desc: 'Vê tabelas, colunas e planos, nunca os dados.',
    icon: <Columns3 size={16} />,
  },
  {
    id: 'read',
    title: 'Ler dados',
    desc: 'Roda SELECT com limite de linhas e tempo.',
    icon: <Eye size={16} />,
  },
  {
    id: 'write',
    title: 'Propor alterações',
    desc: 'Sugere UPDATE e afins; você revisa e roda com prévia.',
    icon: <WandSparkles size={16} />,
  },
]

function Section({
  n,
  title,
  sub,
  children,
}: {
  n: number
  title: string
  sub: string
  children: ReactNode
}) {
  return (
    <section className="flex gap-3.5">
      <span className="mt-px flex h-[22px] w-[22px] flex-none items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-ink-muted">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div>
          <h3 className="text-sm font-semibold leading-snug">{title}</h3>
          <p className="text-[12.5px] text-ink-muted">{sub}</p>
        </div>
        {children}
      </div>
    </section>
  )
}

function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <span className="text-[12.5px] font-medium">
        {label}
        {hint && <span className="font-normal text-ink-muted"> · {hint}</span>}
      </span>
      {children}
    </label>
  )
}

/** Liga/desliga com o texto explicando o que faz. */
function Switch({
  label,
  desc,
  icon,
  checked,
  disabled,
  onChange,
}: {
  label: string
  desc: string
  icon: ReactNode
  checked: boolean
  disabled?: boolean
  onChange?: (v: boolean) => void
}) {
  return (
    <label
      className={cn(
        'relative flex items-center gap-3 px-3 py-2.5',
        disabled ? 'cursor-default' : 'cursor-pointer hover:bg-surface-2/50',
      )}
    >
      <span className="flex-none text-ink-muted">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-medium">{label}</span>
        <span className="block text-xs text-ink-muted">{desc}</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange?.(e.target.checked)}
        className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
      />
      <span
        aria-hidden="true"
        className={cn(
          'relative h-5 w-[34px] flex-none rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-hue/50',
          checked ? 'bg-hue' : 'bg-ink-faint/40',
          disabled && 'opacity-60',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-[left]',
            checked ? 'left-4' : 'left-0.5',
          )}
        />
      </span>
    </label>
  )
}

/** "Outros…": bancos compatíveis com um dos cartões e os que ainda não existem. */
function OthersPicker({ onPick }: { onPick: (engine: SqlEngine, name: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', down)
    return () => document.removeEventListener('mousedown', down)
  }, [open])

  const q = query.trim().toLowerCase()
  const list = OTHER_DATABASES.filter((d) => !q || `${d.name} ${d.sub}`.toLowerCase().includes(q))
  const ready = list.filter((d) => d.engine)
  const soon = list.filter((d) => !d.engine)
  const group = (title: string) => (
    <div className="px-2.5 pb-0.5 pt-2 text-[11.5px] font-semibold text-ink-muted">{title}</div>
  )

  return (
    <div ref={box} className="relative flex-1">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((o) => !o)
          setQuery('')
        }}
        className={cn(
          'flex h-full w-full flex-col items-start gap-px rounded-[10px] border px-3 py-2 text-left',
          open ? 'border-ink bg-surface-1' : 'border-line bg-surface-1 hover:border-ink-faint',
        )}
      >
        <span className="flex w-full items-center text-[13px] font-semibold">
          <span className="flex-1">Outros…</span>
          <ChevronDown size={13} className={cn('transition-transform', open && 'rotate-180')} />
        </span>
        <span className="text-[11.5px] text-ink-muted">ver todos</span>
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Todos os bancos"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              // fecha só a lista, não a janela
              e.preventDefault()
              e.stopPropagation()
              setOpen(false)
            }
          }}
          className="absolute right-0 top-[calc(100%+6px)] z-10 w-[330px] rounded-xl border border-line bg-surface-1 p-2 shadow-xl"
        >
          <span className="flex h-[34px] items-center gap-2 rounded-lg border border-hue px-2.5">
            <Search size={14} className="text-ink-muted" />
            <input
              autoFocus
              aria-label="Buscar banco"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar banco…"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-hidden placeholder:text-ink-faint"
            />
          </span>
          <div className="max-h-[260px] overflow-y-auto">
            {ready.length > 0 && group('Disponíveis')}
            {ready.map((d) => (
              <button
                key={d.name}
                type="button"
                role="menuitem"
                onClick={() => {
                  onPick(d.engine as SqlEngine, d.name)
                  setOpen(false)
                }}
                className="flex h-10 w-full items-center gap-2.5 rounded-lg px-2.5 text-left hover:bg-hue/10 focus:bg-hue/10 focus:outline-hidden"
              >
                <Database size={15} className="flex-none text-hue" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block truncate text-[13px] font-medium">{d.name}</span>
                  <span className="block text-[11.5px] text-ink-muted">{d.sub}</span>
                </span>
              </button>
            ))}
            {soon.length > 0 && group('Em breve')}
            {soon.map((d) => (
              <div
                key={d.name}
                role="menuitem"
                aria-disabled="true"
                className="flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-ink-faint"
              >
                <Database size={15} className="flex-none" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="block text-[13px] font-medium">{d.name}</span>
                  <span className="block text-[11.5px]">{d.sub}</span>
                </span>
                <span className="rounded-full bg-surface-2 px-2 py-px text-[11px] text-ink-muted">
                  em breve
                </span>
              </div>
            ))}
            {list.length === 0 && (
              <p className="px-2.5 py-3 text-[12.5px] text-ink-muted">Nenhum banco com esse nome.</p>
            )}
          </div>
          <p className="mt-1.5 border-t border-surface-2 px-2.5 pt-2 text-xs text-ink-muted">
            Os mais usados ficam fixos nos cartões ao lado.
          </p>
        </div>
      )}
    </div>
  )
}

/** Nova conexão ou edição. A senha digitada vai direto para o cofre: a tela nunca recebe a guardada. */
export function ConnectionDialog({
  initial,
  onClose,
}: {
  initial: SqlConnection | null
  onClose: () => void
}) {
  const connections = useSql((s) => s.connections)
  const secure = useSql((s) => s.secure)
  const projects = useMemo(() => [...new Set(connections.map((c) => c.project))].sort(), [connections])
  const [form, setForm] = useState<Omit<SqlConnectionInput, 'password'>>(() =>
    initial
      ? { ...initial }
      : {
          project: '',
          env: 'dev',
          engine: 'mysql',
          host: 'localhost',
          port: DEFAULT_PORT.mysql,
          user: '',
          database: '',
          ssl: false,
          sslVerify: true,
          sslCa: '',
          masks: [...DEFAULT_MASKS],
          ...defaultsFor('dev'),
        },
  )
  const [password, setPassword] = useState('')
  const [clearPassword, setClearPassword] = useState(false)
  const [url, setUrl] = useState('')
  const [mask, setMask] = useState('')
  const [allMasks, setAllMasks] = useState(false)
  const [test, setTest] = useState<{ tone: 'ok' | 'danger' | 'muted'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]): void => {
    setForm((f) => ({ ...f, [key]: value }))
    setTest(null)
  }
  // SQLite é um arquivo deste computador: sem host, usuário, senha nem SSL.
  const isFile = form.engine === 'sqlite'
  // Fora deste computador: SSL com certificado conferido, sempre (o processo principal também recusa).
  const remote = !isFile && !isLoopbackHost(form.host)
  const sslOn = remote || form.ssl
  const input = (): SqlConnectionInput => ({
    ...form,
    ssl: sslOn,
    sslVerify: remote || form.sslVerify,
    id: initial?.id,
    password: clearPassword ? '' : password ? password : null,
  })

  const applyUrl = (text: string): void => {
    setUrl(text)
    const parsed = parseConnectionUrl(text)
    if (!parsed) return
    const { password: pass, ...rest } = parsed
    setForm((f) => ({ ...f, ...rest }))
    if (pass) setPassword(pass)
    setUrl('')
    setTest({ tone: 'muted', text: 'Dados preenchidos pela string de conexão.' })
  }

  const changeEnv = (env: SqlEnv): void => {
    // Produção e homologação nascem com o cadeado fechado e o agente só no schema.
    setForm((f) => ({ ...f, env, ...(initial ? {} : defaultsFor(env)) }))
    setTest(null)
  }

  const changeEngine = (engine: SqlEngine): void => {
    setForm((f) => {
      if (engine === f.engine) return f
      const toFile = engine === 'sqlite'
      const fromFile = f.engine === 'sqlite'
      return {
        ...f,
        engine,
        host: toFile ? '' : fromFile ? 'localhost' : f.host,
        ssl: toFile ? false : f.ssl,
        user: toFile ? '' : f.user,
        database: toFile || fromFile ? '' : f.database,
        port: toFile ? 0 : fromFile || f.port === DEFAULT_PORT[f.engine] ? DEFAULT_PORT[engine] : f.port,
      }
    })
    setTest(null)
  }

  const runTest = async (): Promise<void> => {
    setBusy(true)
    setTest({ tone: 'muted', text: isFile ? 'Abrindo…' : 'Conectando…' })
    try {
      const r = await api.sql.test(input())
      const verb = isFile ? 'Abriu' : 'Conectou'
      const ssl = !isFile && sslOn ? ' · SSL conferido' : ''
      setTest({ tone: 'ok', text: `${verb} em ${r.ms} ms${r.version ? ` · ${r.version}` : ''}${ssl}` })
    } catch (err) {
      setTest({ tone: 'danger', text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  const valid = isFile
    ? form.project.trim() && isSqlitePath(form.database)
    : form.project.trim() && form.host.trim() && form.user.trim() && form.port > 0

  const pickFile = async (): Promise<void> => {
    const file = await api.sql.pickSqlite()
    if (!file) return
    setForm((f) => ({
      ...f,
      database: file,
      project:
        f.project.trim() || databaseLabel({ engine: 'sqlite', database: file }).replace(/\.[^.]+$/, ''),
    }))
    setTest(null)
  }
  const submit = async (): Promise<void> => {
    if (!valid) return
    setBusy(true)
    const saved = await useSql.getState().save(input())
    setBusy(false)
    if (saved) onClose()
  }

  const addMask = (): void => {
    const m = mask.trim().toLowerCase()
    if (m && !form.masks.includes(m)) set('masks', [...form.masks, m])
    setMask('')
  }
  const isDefaultMasks =
    form.masks.length === DEFAULT_MASKS.length && DEFAULT_MASKS.every((m) => form.masks.includes(m))
  const shownMasks = allMasks ? form.masks : form.masks.slice(0, MASKS_SHOWN)
  const hiddenMasks = form.masks.length - shownMasks.length

  const fileName = isFile && form.database ? databaseLabel(form) : ''
  const fileFolder = fileName ? form.database.slice(0, form.database.length - fileName.length - 1) : ''

  const status = test && (
    <span
      role="status"
      className={cn(
        'flex items-start gap-1.5 text-[12.5px]',
        test.tone === 'ok' ? 'text-ok' : test.tone === 'danger' ? 'text-danger' : 'text-ink-muted',
      )}
    >
      {test.tone === 'ok' && <Check size={14} strokeWidth={2.4} className="mt-0.5 flex-none" />}
      <span className="min-w-0">{test.text}</span>
    </span>
  )

  return (
    <Modal
      title={initial ? 'Editar conexão' : 'Nova conexão'}
      subtitle="Onde está o banco e o que pode ser feito nele."
      icon={<Database size={18} />}
      onClose={onClose}
      width="max-w-[720px]"
      scroll
      footerStart={status}
      footer={
        <>
          {initial && (
            <Button
              variant="ghost"
              icon={<Trash2 size={13} />}
              className="text-danger hover:text-danger"
              onClick={() => {
                onClose()
                void useSql.getState().remove(initial.id)
              }}
            >
              Apagar
            </Button>
          )}
          <Button
            variant="outline"
            icon={<Plug size={13} />}
            disabled={busy || !valid}
            onClick={() => void runTest()}
          >
            {test?.tone === 'ok' || test?.tone === 'danger' ? 'Testar de novo' : 'Testar'}
          </Button>
          <Button variant="hue" disabled={busy || !valid} onClick={() => void submit()}>
            Salvar conexão
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <Section
          n={1}
          title="Banco"
          sub={isFile ? 'Escolha o tipo e o arquivo.' : 'Escolha o tipo e diga onde ele está.'}
        >
          <div role="radiogroup" aria-label="Tipo de banco" className="flex gap-2">
            {ENGINE_CARDS.map(({ engine, sub }) => {
              const on = form.engine === engine
              return (
                <button
                  key={engine}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={ENGINE_LABEL[engine]}
                  onClick={() => changeEngine(engine)}
                  className={cn(
                    'flex flex-1 flex-col items-start gap-px rounded-[10px] px-3 py-2 text-left',
                    on
                      ? 'border-[1.5px] border-hue bg-hue/6'
                      : 'border border-line bg-surface-1 hover:border-ink-faint',
                  )}
                >
                  <span className="flex w-full items-center text-[13px] font-semibold">
                    <span className="flex-1">{ENGINE_LABEL[engine]}</span>
                    {on && (
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-hue text-white">
                        <Check size={10} strokeWidth={3} />
                      </span>
                    )}
                  </span>
                  <span className="text-[11.5px] text-ink-muted">{sub}</span>
                </button>
              )
            })}
            <OthersPicker
              onPick={(engine, name) => {
                changeEngine(engine)
                setTest({ tone: 'muted', text: `${name} usa a opção ${ENGINE_LABEL[engine]}.` })
              }}
            />
          </div>

          {isFile ? (
            <>
              <div className="flex items-center gap-3 rounded-[10px] border border-line bg-surface-1 p-3">
                <span className="flex h-[38px] w-[38px] flex-none items-center justify-center rounded-[9px] bg-hue/10 text-hue">
                  <FileText size={19} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-mono text-[13px] font-semibold">
                    {fileName || 'Nenhum arquivo escolhido'}
                  </div>
                  <input
                    aria-label="Arquivo do banco"
                    value={form.database}
                    onChange={(e) => set('database', e.target.value)}
                    placeholder="ou cole o caminho: C:\Users\voce\Downloads\loja.sqlite"
                    title={fileFolder || undefined}
                    className="w-full truncate bg-transparent font-mono text-[11.5px] text-ink-muted outline-hidden placeholder:text-ink-faint"
                  />
                </div>
                <Button variant="outline" onClick={() => void pickFile()}>
                  {fileName ? 'Trocar arquivo' : 'Escolher…'}
                </Button>
              </div>
              <p className="flex items-start gap-2 text-[12.5px] leading-snug text-ink-muted">
                <ShieldCheck size={14} className="mt-px flex-none text-ok" />
                Arquivo deste computador: sem host, senha ou rede. Nenhum comando abre ou cria outro arquivo,
                nem carrega extensões.
              </p>
            </>
          ) : (
            <>
              <label className="flex h-[34px] items-center gap-2 rounded-[9px] border border-dashed border-ink-faint/60 px-3 text-ink-muted focus-within:border-hue">
                <ClipboardPaste size={14} className="flex-none" />
                <input
                  aria-label="Colar string de conexão"
                  value={url}
                  onChange={(e) => applyUrl(e.target.value)}
                  placeholder="Tem uma string de conexão? Cole aqui e os campos se preenchem"
                  className="min-w-0 flex-1 bg-transparent font-mono text-xs text-ink outline-hidden placeholder:font-sans placeholder:text-[12.5px] placeholder:text-ink-muted"
                />
              </label>
              <div className="flex gap-2.5">
                <Field label="Host" className="flex-1">
                  <input
                    value={form.host}
                    onChange={(e) => set('host', e.target.value)}
                    className={cn(FIELD, 'font-mono')}
                  />
                </Field>
                <Field label="Porta" className="w-[92px] flex-none">
                  <input
                    inputMode="numeric"
                    value={form.port || ''}
                    onChange={(e) => set('port', Number(e.target.value.replace(/\D/g, '')) || 0)}
                    className={cn(FIELD, 'font-mono')}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-3 gap-2.5">
                <Field label="Usuário">
                  <input
                    value={form.user}
                    onChange={(e) => set('user', e.target.value)}
                    autoComplete="off"
                    className={cn(FIELD, 'font-mono')}
                  />
                </Field>
                <Field label="Senha">
                  <span className="relative block">
                    <KeyRound
                      size={13}
                      className="pointer-events-none absolute left-3 top-3 text-ink-faint"
                    />
                    <input
                      type="password"
                      value={password}
                      disabled={clearPassword}
                      onChange={(e) => {
                        setPassword(e.target.value)
                        setTest(null)
                      }}
                      autoComplete="new-password"
                      placeholder={initial?.hasPassword ? '•••••••• (guardada)' : ''}
                      className={cn(FIELD, 'pl-8')}
                    />
                  </span>
                </Field>
                <Field label={form.engine === 'postgres' ? 'Banco' : 'Banco padrão'}>
                  <input
                    value={form.database}
                    onChange={(e) => set('database', e.target.value)}
                    className={cn(FIELD, 'font-mono')}
                  />
                </Field>
              </div>
              <div className="-mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span className="flex items-center gap-1.5">
                  <Lock size={12} className="text-ok" />
                  {secure
                    ? 'A senha fica no cofre do sistema e nunca aparece na tela nem vai para o agente.'
                    : 'Sem cofre neste sistema: a senha fica só até fechar o app.'}
                </span>
                {initial?.hasPassword && (
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={clearPassword}
                      onChange={(e) => setClearPassword(e.target.checked)}
                    />
                    Esquecer a senha guardada
                  </label>
                )}
              </div>
            </>
          )}
        </Section>

        <Section n={2} title="Nome e ambiente" sub="Produção e homologação ganham travas extras.">
          <div className="flex items-end gap-2.5">
            <Field label="Projeto" hint="agrupa na lateral" className="flex-1">
              <input
                autoFocus
                aria-label="Projeto (agrupa na lateral)"
                list="sql-projects"
                value={form.project}
                onChange={(e) => set('project', e.target.value)}
                placeholder="Ex.: Loja Exemplo"
                className={FIELD}
              />
              <datalist id="sql-projects">
                {projects.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </Field>
            <div className="flex flex-[1.3] flex-col gap-1.5">
              <span className="text-[12.5px] font-medium">Ambiente</span>
              <div
                role="radiogroup"
                aria-label="Ambiente"
                className="flex h-9 rounded-[9px] border border-line bg-surface-2 p-0.5"
              >
                {SQL_ENVS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    role="radio"
                    aria-checked={form.env === e}
                    onClick={() => changeEnv(e)}
                    className={cn(
                      'flex flex-1 items-center justify-center gap-1.5 rounded-[7px] px-1.5 text-[12.5px]',
                      form.env === e
                        ? 'bg-surface-1 font-semibold text-ink shadow-xs'
                        : 'text-ink-muted hover:text-ink',
                    )}
                  >
                    <span className={cn('h-[7px] w-[7px] flex-none rounded-full', ENV_DOT[e])} />
                    {ENV_LABEL[e]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </Section>

        <Section n={3} title="Proteções" sub="Valem para você e para o agente.">
          <div className="flex flex-col divide-y divide-surface-2 rounded-[10px] border border-line bg-surface-1">
            {!isFile && (
              <>
                <Switch
                  label="Conexão criptografada (SSL)"
                  desc={
                    remote
                      ? 'Obrigatória e com certificado conferido, porque o banco está fora deste computador.'
                      : 'Opcional neste computador; fora dele é sempre ligada.'
                  }
                  icon={<ShieldCheck size={15} />}
                  checked={sslOn}
                  disabled={remote}
                  onChange={(v) => set('ssl', v)}
                />
                {sslOn && (
                  <>
                    <Switch
                      label="Conferir o certificado"
                      desc="Recusa um servidor que não prove ser o banco certo."
                      icon={<Check size={15} />}
                      checked={remote || form.sslVerify}
                      disabled={remote}
                      onChange={(v) => set('sslVerify', v)}
                    />
                    <div className="flex items-center gap-2 px-3 py-2.5">
                      <span className="relative block min-w-0 flex-1">
                        <FileKey
                          size={13}
                          className="pointer-events-none absolute left-3 top-3 text-ink-faint"
                        />
                        <input
                          aria-label="Certificado da empresa (CA)"
                          value={form.sslCa}
                          onChange={(e) => set('sslCa', e.target.value)}
                          placeholder="Certificado da empresa (.pem), se o banco usar um próprio"
                          className={cn(FIELD, 'pl-8 font-mono text-xs')}
                        />
                      </span>
                      <Button
                        variant="outline"
                        onClick={() =>
                          void api.sql.pickCa().then((file) => {
                            if (file) set('sslCa', file)
                          })
                        }
                      >
                        Escolher…
                      </Button>
                    </div>
                  </>
                )}
              </>
            )}
            <Switch
              label="Abas novas só leitura"
              desc="O cadeado começa fechado; você abre quando for alterar."
              icon={<Lock size={15} />}
              checked={form.lockByDefault}
              onChange={(v) => set('lockByDefault', v)}
            />
            <Switch
              label="Alterações com prévia"
              desc="Mostra quantas linhas mudariam antes de confirmar ou desfazer."
              icon={<Undo2 size={15} />}
              checked={form.previewWrites}
              onChange={(v) => set('previewWrites', v)}
            />
          </div>
        </Section>

        <Section n={4} title="Agente de IA" sub="O que ele pode fazer nesta conexão.">
          <div role="radiogroup" aria-label="O que o agente pode" className="grid grid-cols-4 gap-2">
            {AGENT_CARDS.map((a) => {
              const on = form.agent === a.id
              return (
                <label
                  key={a.id}
                  className={cn(
                    'relative flex cursor-pointer flex-col items-start gap-1 rounded-[10px] px-3 py-2.5 has-focus-visible:ring-2 has-focus-visible:ring-hue-assistant/40',
                    on
                      ? 'border-[1.5px] border-hue-assistant bg-hue-assistant/[0.07]'
                      : 'border border-line bg-surface-1 hover:border-ink-faint',
                  )}
                >
                  <input
                    type="radio"
                    name="agent"
                    aria-label={a.title}
                    checked={on}
                    onChange={() => set('agent', a.id)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  <span className={on ? 'text-hue-assistant' : 'text-ink-muted'}>{a.icon}</span>
                  <span className="text-[13px] font-semibold">{a.title}</span>
                  <span className="text-[11.5px] leading-snug text-ink-muted">{a.desc}</span>
                </label>
              )
            })}
          </div>

          {agentReadsData(form.agent) && (
            <div className="flex flex-col gap-2 rounded-[10px] border border-line bg-surface-1 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <KeyRound size={14} className="text-ink-muted" />
                <span className="text-[13px] font-medium">Colunas ocultas</span>
                <span className="text-xs text-ink-muted">
                  chegam ao agente como ••• (* vale qualquer coisa)
                </span>
                <span className="flex-1" />
                {!isDefaultMasks && (
                  <button
                    type="button"
                    onClick={() => set('masks', [...DEFAULT_MASKS])}
                    className="text-xs text-hue-assistant underline-offset-2 hover:underline"
                  >
                    restaurar padrão
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {shownMasks.map((m) => (
                  <span
                    key={m}
                    className="inline-flex h-[23px] items-center gap-1 rounded-md bg-surface-2 pl-2 pr-1 font-mono text-xs"
                  >
                    {m}
                    <button
                      type="button"
                      aria-label={`Tirar ${m}`}
                      onClick={() =>
                        set(
                          'masks',
                          form.masks.filter((x) => x !== m),
                        )
                      }
                      className="rounded-sm p-0.5 text-ink-faint hover:text-ink"
                    >
                      <X size={10} />
                    </button>
                  </span>
                ))}
                {hiddenMasks > 0 && (
                  <button
                    type="button"
                    onClick={() => setAllMasks(true)}
                    className="h-[23px] rounded-md border border-line px-2 text-xs font-medium text-hue-assistant hover:bg-surface-2"
                  >
                    +{hiddenMasks} padrões
                  </button>
                )}
                <input
                  aria-label="Nova coluna oculta"
                  value={mask}
                  onChange={(e) => setMask(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      addMask()
                    }
                  }}
                  onBlur={addMask}
                  placeholder="+ *rg*"
                  className="h-[23px] w-24 rounded-md border border-dashed border-ink-faint/60 bg-transparent px-2 font-mono text-xs outline-hidden focus:border-hue-assistant"
                />
              </div>
            </div>
          )}
          {form.env === 'prod' && form.agent !== 'none' && (
            <p className="text-xs text-warn">
              Em produção, prefira um usuário do banco só de leitura: é a trava que não depende do app.
            </p>
          )}
        </Section>
      </div>
    </Modal>
  )
}
