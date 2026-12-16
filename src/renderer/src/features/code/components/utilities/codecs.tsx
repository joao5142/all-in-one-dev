import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { copyText } from '@/lib/clipboard'
import { HASHES, base64Decode, base64Encode, decodeJwt, hashText, type HashName } from '../../utils/codecs'
import { AREA, attempt } from './shared'
import { Title, Output, Problem, Segmented, Sizes, TwoWay } from './controls'

export function JwtPanel() {
  const [token, setToken] = useState('')
  const result = useMemo(() => (token.trim() ? attempt(() => decodeJwt(token)) : null), [token])
  return (
    <>
      <Title hint="Mostra o conteúdo do token. Não confere a assinatura, então não prova que o token é verdadeiro.">
        JWT
      </Title>
      <textarea
        aria-label="Token JWT"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        placeholder="Cole o token (com ou sem “Bearer”)"
        className={AREA}
        spellCheck={false}
      />
      {result && !result.ok && <Problem>{result.error}</Problem>}
      {result?.ok && (
        <>
          {result.value.expired !== null && (
            <p
              className={cn(
                'rounded-lg border px-3 py-2 text-[13px]',
                result.value.expired ? 'border-danger/40 bg-danger/10' : 'border-ok/40 bg-ok/10',
              )}
            >
              {result.value.expired ? 'Token vencido.' : 'Token dentro da validade.'}{' '}
              {result.value.dates.map((d) => `${d.label} ${d.when.toLocaleString('pt-BR')}`).join(' · ')}
            </p>
          )}
          <Output label="Conteúdo (payload)" value={JSON.stringify(result.value.payload, null, 2)} />
          <Output label="Cabeçalho" value={JSON.stringify(result.value.header, null, 2)} />
        </>
      )}
    </>
  )
}

export function Base64Panel() {
  const [urlSafe, setUrlSafe] = useState(false)
  const encode = useMemo(() => (t: string) => base64Encode(t, urlSafe), [urlSafe])
  return (
    <TwoWay
      title="Base64"
      hint="Texto em UTF-8 (acentos funcionam). Ao decodificar, aceita também o formato url-safe."
      encode={encode}
      decode={base64Decode}
      extra={
        <label className="flex items-center gap-1.5 text-xs text-ink-muted">
          <input type="checkbox" checked={urlSafe} onChange={(e) => setUrlSafe(e.target.checked)} /> url-safe
        </label>
      }
    />
  )
}

const urlDecode = (t: string): string => {
  try {
    return decodeURIComponent(t.replace(/\+/g, ' '))
  } catch {
    throw new Error('Sequência % inválida.')
  }
}

export const UrlPanel = () => (
  <TwoWay
    title="URL encode"
    hint="Para valores de parâmetros (encodeURIComponent)."
    encode={encodeURIComponent}
    decode={urlDecode}
  />
)

export function UuidPanel() {
  const [count, setCount] = useState(5)
  const [round, setRound] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => Array.from({ length: count }, () => crypto.randomUUID()), [count, round])
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Title hint="Versão 4 (aleatório).">UUID</Title>
        <span className="flex-1" />
        <Sizes label="Quantidade" value={count} onChange={setCount} sizes={[1, 5, 10, 20]} />
        <Button icon={<RefreshCw size={14} />} onClick={() => setRound((r) => r + 1)}>
          Gerar
        </Button>
        <Button variant="hue" icon={<Copy size={14} />} onClick={() => void copyText(list.join('\n'))}>
          Copiar todos
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        {list.map((id) => (
          <button
            key={id}
            type="button"
            title="Copiar"
            onClick={() => void copyText(id)}
            className="rounded-lg border border-line bg-surface-1 px-3 py-1.5 text-left font-mono text-[13px] hover:border-ink-faint"
          >
            {id}
          </button>
        ))}
      </div>
    </>
  )
}

export function HashPanel() {
  const [text, setText] = useState('')
  const [algorithm, setAlgorithm] = useState<HashName>('SHA-256')
  const [hash, setHash] = useState('')
  const latest = useRef(0)
  useEffect(() => {
    const run = ++latest.current
    if (!text) return setHash('')
    void hashText(text, algorithm).then((h) => run === latest.current && setHash(h))
  }, [text, algorithm])
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Title hint="Do texto exatamente como digitado (UTF-8). Não use hash puro para guardar senhas.">
          Hash
        </Title>
        <span className="flex-1" />
        <Segmented
          label="Algoritmo"
          value={algorithm}
          onChange={setAlgorithm}
          items={HASHES.map((h) => [h, h])}
        />
      </div>
      <textarea
        aria-label="Texto"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Texto"
        className={AREA}
        spellCheck={false}
      />
      <Output label={algorithm} value={hash} />
    </>
  )
}
