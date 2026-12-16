import { useMemo, useState } from 'react'
import { Copy, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, IconButton } from '@/components/ui/Button'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/cn'
import {
  DEFAULT_PASSWORD,
  generatePassphrase,
  generatePassword,
  generatePin,
  generateSecret,
  passphraseBits,
  passwordBits,
  strength,
  type PasswordOptions,
} from '../../utils/password'
import { attempt } from './shared'
import { Title, Problem, Segmented, Sizes, Toggle } from './controls'

type PasswordMode = 'password' | 'phrase' | 'pin'

const CLEAR_MS = 30_000

let clearTimer: number | undefined

/** Copia e, 30 s depois, limpa a área de transferência se ela ainda tiver o que foi copiado. */
async function copySecret(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
  } catch {
    return toast.error('Não foi possível copiar.')
  }
  toast.success('Copiado. A área de transferência é limpa em 30 s.')
  window.clearTimeout(clearTimer)
  clearTimer = window.setTimeout(() => {
    void navigator.clipboard
      .readText()
      .then((now) => (now === value ? navigator.clipboard.writeText('') : undefined))
      .catch(() => undefined)
  }, CLEAR_MS)
}

export function PasswordPanel() {
  const [mode, setMode] = useState<PasswordMode>('password')
  const [options, setOptions] = useState<PasswordOptions>(DEFAULT_PASSWORD)
  const [words, setWords] = useState(6)
  const [pinLength, setPinLength] = useState(6)
  const [round, setRound] = useState(0)
  const [secret, setSecret] = useState('')

  // A senha vive só nesta tela: não entra em store, arquivo nem histórico.
  const result = useMemo(
    () =>
      attempt(() =>
        mode === 'password'
          ? generatePassword(options)
          : mode === 'phrase'
            ? generatePassphrase(words)
            : generatePin(pinLength),
      ),
    // `round` existe para gerar outra com as mesmas opções.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mode, options, words, pinLength, round],
  )
  const value = result.ok ? result.value : ''
  const bits =
    mode === 'password'
      ? passwordBits(options)
      : mode === 'phrase'
        ? passphraseBits(words)
        : pinLength * Math.log2(10)
  const s = strength(bits)
  const set = (patch: Partial<PasswordOptions>) => setOptions((o) => ({ ...o, ...patch }))

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Title>Gerador de senha</Title>
        <span className="flex-1" />
        <Segmented
          label="Tipo"
          value={mode}
          onChange={setMode}
          items={[
            ['password', 'Senha'],
            ['phrase', 'Frase-senha'],
            ['pin', 'PIN'],
          ]}
        />
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-surface-1 p-5">
        <div className="flex items-center gap-3">
          <output
            aria-label="Senha gerada"
            className="min-w-0 flex-1 select-all break-all font-mono text-[22px] font-medium tracking-wide"
          >
            {[...value].map((ch, i) => (
              <span
                key={i}
                className={/\d/.test(ch) ? 'text-hue' : /[^A-Za-z0-9-]/.test(ch) ? 'text-danger' : ''}
              >
                {ch}
              </span>
            ))}
          </output>
          <IconButton
            label="Gerar outra"
            className="h-9 w-9 border border-line"
            onClick={() => setRound((r) => r + 1)}
          >
            <RefreshCw size={16} />
          </IconButton>
          <Button
            variant="hue"
            size="lg"
            icon={<Copy size={15} />}
            disabled={!value}
            onClick={() => void copySecret(value)}
          >
            Copiar
          </Button>
        </div>
        {!result.ok && <Problem>{result.error}</Problem>}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex w-[180px] gap-1" role="img" aria-label={`Força: ${s.label}`}>
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={cn(
                  'h-1.5 flex-1 rounded-full',
                  n <= s.level
                    ? s.level <= 1
                      ? 'bg-danger'
                      : s.level === 2
                        ? 'bg-warn'
                        : 'bg-ok'
                    : 'bg-surface-3',
                )}
              />
            ))}
          </div>
          <b className={s.level <= 1 ? 'text-danger' : s.level === 2 ? 'text-warn' : 'text-ok'}>{s.label}</b>
          <span className="text-xs text-ink-muted">
            cerca de {Math.round(bits)} bits de entropia
            {mode === 'pin' ? ' · PIN só serve onde há limite de tentativas' : ''}
          </span>
        </div>
      </div>

      {mode === 'password' && (
        <div className="flex flex-col">
          <div className="flex flex-wrap items-center gap-3 pb-2">
            <span className="flex-1">Tamanho</span>
            <Sizes
              label="Tamanho da senha"
              value={options.length}
              onChange={(length) => set({ length })}
              sizes={[12, 16, 20, 24, 32, 48]}
            />
          </div>
          <Toggle label="Maiúsculas (A–Z)" on={options.upper} onChange={(upper) => set({ upper })} />
          <Toggle label="Minúsculas (a–z)" on={options.lower} onChange={(lower) => set({ lower })} />
          <Toggle label="Números (0–9)" on={options.digits} onChange={(digits) => set({ digits })} />
          <Toggle label="Símbolos (!@#$…)" on={options.symbols} onChange={(symbols) => set({ symbols })} />
          <Toggle
            label="Evitar parecidos (I l 1 O 0 o)"
            on={options.avoidLookalikes}
            onChange={(avoidLookalikes) => set({ avoidLookalikes })}
          />
          <Toggle
            label={'Só símbolos seguros para .env e shell (sem aspas, crase, $, # e =)'}
            on={options.safeSymbols}
            onChange={(safeSymbols) => set({ safeSymbols })}
          />
        </div>
      )}
      {mode === 'phrase' && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1">
            Palavras
            <span className="block text-xs text-ink-muted">
              Palavras comuns em português, sem acento, com um número. Boa para senha que você digita.
            </span>
          </span>
          <Sizes label="Quantidade de palavras" value={words} onChange={setWords} sizes={[4, 5, 6, 7, 8]} />
        </div>
      )}
      {mode === 'pin' && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex-1">Dígitos</span>
          <Sizes label="Quantidade de dígitos" value={pinLength} onChange={setPinLength} sizes={[4, 6, 8]} />
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink-faint">Segredo para sistemas</span>
          <Button size="sm" onClick={() => setSecret(generateSecret(64, 'base64'))}>
            Segredo JWT (base64, 64 bytes)
          </Button>
          <Button size="sm" onClick={() => setSecret(generateSecret(32, 'hex'))}>
            Chave hex (32 bytes)
          </Button>
        </div>
        {secret && (
          <div className="flex items-start gap-2 rounded-lg border border-line bg-surface-1 px-3 py-2">
            <code className="min-w-0 flex-1 select-all break-all font-mono text-xs">{secret}</code>
            <IconButton label="Copiar segredo" onClick={() => void copySecret(secret)}>
              <Copy size={14} />
            </IconButton>
          </div>
        )}
      </div>

      <p className="flex gap-2 rounded-lg border border-hue/30 bg-hue/10 px-3 py-2.5 text-xs">
        <ShieldCheck size={15} className="mt-px flex-none text-hue" />
        <span>
          Gerada no seu computador, sem rede. Não fica em histórico, backup nem no assistente, e some ao sair
          desta tela. Ao copiar, a área de transferência é limpa em 30 s se ainda tiver a senha. O histórico
          do Windows (Win+V), se estiver ligado, pode guardar uma cópia. Guarde a senha no seu gerenciador de
          senhas.
        </span>
      </p>
    </>
  )
}
