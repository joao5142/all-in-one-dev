import { SettingRow } from '@/components/ui/SettingRow'
import { useEffect, useState } from 'react'
import { FolderPlus, KeyRound, Plus, Search, X } from 'lucide-react'
import type { GitAuthor } from '@shared/assistant'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { Button, IconButton } from '@/components/ui/Button'
import { Status } from '@/components/ui/Status'
import { useAssistant } from './assistant-store'

const FIELD =
  'h-8 w-full min-w-0 rounded-lg border border-line bg-bg px-2.5 text-ink placeholder:text-ink-faint'

/** Linha "rótulo · valor · ação" usada na tela de Ajustes. */
/** Ajustes do assistente: o que ele altera e lê, modelo, chave e "Nunca ler". */
export function AssistantSettings() {
  const status = useAssistant((s) => s.status)
  const { saveSettings, addReadFolder, removeReadFolder, openEnvFile, loadStatus } = useAssistant.getState()
  const [model, setModel] = useState('')
  const savedDeny = status?.settings.deny.join('\n') ?? ''
  const [deny, setDeny] = useState(savedDeny)

  useEffect(() => {
    void loadStatus()
  }, [loadStatus])
  useEffect(() => setModel(status?.settings.model ?? ''), [status?.settings.model])
  useEffect(() => setDeny(savedDeny), [savedDeny])

  if (!status) return <p className="text-ink-muted">Carregando…</p>
  const { readRoots, claudeCode } = status.settings

  return (
    <div className="flex flex-col gap-3">
      <SettingRow label="Altera">
        <span className="break-all font-mono text-xs">{status.root}</span>
        <p className="text-xs text-ink-faint">
          Só esta pasta. Apagar manda para a lixeira; antes de sobrescrever, a versão anterior é guardada.
        </p>
      </SettingRow>

      <SettingRow label="Lê também">
        <div className="flex flex-col gap-1">
          {readRoots.length === 0 && <span className="text-ink-faint">Nenhum repositório autorizado.</span>}
          <span className="text-xs text-ink-faint">
            Pode ser um repositório ou uma pasta que reúne vários (ex.: Empresa\Repositories). Ligue cada
            fonte ao projeto em Horas → Ajustes do projeto.
          </span>
          {readRoots.map((r) => (
            <div key={r.name} className="flex min-w-0 items-center gap-2">
              <span className="font-semibold">{r.name}</span>
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-ink-muted" title={r.path}>
                {r.path}
              </span>
              <IconButton label={`Tirar ${r.name}`} onClick={() => void removeReadFolder(r.name)}>
                <X size={13} />
              </IconButton>
            </div>
          ))}
          <label className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              checked={claudeCode}
              disabled={!status.claudeCodeDir}
              onChange={(e) => void saveSettings({ claudeCode: e.target.checked })}
              className="accent-[rgb(var(--accent))]"
            />
            Histórico do Claude Code
            {!status.claudeCodeDir && (
              <span className="text-xs text-ink-faint">(pasta ~/.claude/projects não encontrada)</span>
            )}
          </label>
          <p className="text-xs text-ink-faint">
            Somente leitura: arquivos, commits e sessões, nunca alterados.
          </p>
        </div>
      </SettingRow>
      <div className="pl-[156px]">
        <Button size="sm" icon={<FolderPlus size={13} />} onClick={() => void addReadFolder()}>
          Autorizar repositório
        </Button>
      </div>

      <GitIdentitiesRow />

      <SettingRow
        label="Modelo"
        action={
          !status.modelFromEnv && model.trim() && model.trim() !== status.settings.model ? (
            <Button size="sm" onClick={() => void saveSettings({ model })}>
              Salvar
            </Button>
          ) : undefined
        }
      >
        <input
          value={status.modelFromEnv ?? model}
          disabled={Boolean(status.modelFromEnv)}
          onChange={(e) => setModel(e.target.value)}
          aria-label="Modelo (id no OpenRouter)"
          className={`${FIELD} max-w-[360px] font-mono text-xs disabled:opacity-70`}
        />
        <p className="pt-1 text-xs text-ink-faint">
          {status.modelFromEnv
            ? 'Definido no .env (OPENROUTER_ASSISTANT_MODEL): apague a linha para escolher aqui.'
            : 'Id do OpenRouter. Precisa aceitar ferramentas (tools). Também dá para definir OPENROUTER_ASSISTANT_MODEL no .env.'}
        </p>
      </SettingRow>

      <SettingRow
        label="Chave"
        action={
          <Button size="sm" icon={<KeyRound size={13} />} onClick={() => void openEnvFile()}>
            Abrir .env
          </Button>
        }
      >
        {status.hasKey ? (
          <Status tone="ok">encontrada em {status.keySource}</Status>
        ) : (
          <Status tone="warn">não definida: preencha OPENROUTER_API_KEY no .env</Status>
        )}
      </SettingRow>

      <SettingRow label="Nunca ler">
        <textarea
          rows={6}
          value={deny}
          spellCheck={false}
          aria-label="Nunca ler (um padrão por linha)"
          onChange={(e) => setDeny(e.target.value)}
          onBlur={() => deny !== savedDeny && void saveSettings({ deny: deny.split('\n') })}
          className="w-full max-w-[420px] resize-y rounded-lg border border-line bg-bg px-2.5 py-2 font-mono text-xs text-ink"
        />
        <p className="text-xs text-ink-faint">
          Um padrão por linha. <code className="font-mono">*</code> vale dentro de um nome,{' '}
          <code className="font-mono">**</code> atravessa pastas. Arquivos .env, chaves e o .git nunca são
          abertos.
        </p>
      </SettingRow>

      <SettingRow label="O que sai daqui">
        <ul className="flex flex-col gap-0.5 text-ink-muted">
          <li>A pergunta e o conteúdo do que for lido vão para o modelo pelo OpenRouter.</li>
          <li>Senhas, tokens e chaves no meio do texto saem como [OCULTADO].</li>
          <li>Só vai para provedores que não guardam nem treinam com o que é enviado.</li>
        </ul>
      </SettingRow>
    </div>
  )
}

/**
 * "Você no git": como o usuário aparece nos commits. Sem nada aqui, vale o nome
 * e o e-mail configurados no git, que muitas vezes não batem com os commits
 * (ex.: e-mail noreply do GitHub). O botão lista os autores dos repositórios
 * liberados para escolher com um clique.
 */
function GitIdentitiesRow() {
  const status = useAssistant((s) => s.status)
  const saveSettings = useAssistant((s) => s.saveSettings)
  const [text, setText] = useState('')
  const [authors, setAuthors] = useState<GitAuthor[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const saved = status?.settings.gitIdentities ?? []
  const has = (id: string) => saved.some((s) => s.toLowerCase() === id.toLowerCase())
  const save = (list: string[]) => void saveSettings({ gitIdentities: list })
  const add = (id: string) => {
    const clean = id.trim()
    if (clean && !has(clean)) save([...saved, clean])
  }

  const findAuthors = async () => {
    setLoading(true)
    setError(null)
    try {
      setAuthors(await api.assistant.gitAuthors())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <SettingRow label="Você no git">
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {saved.length === 0 && (
            <span className="text-ink-faint">O nome e o e-mail configurados no git de cada repositório.</span>
          )}
          {saved.map((id) => (
            <span
              key={id}
              className="inline-flex h-7 items-center gap-1 rounded-full border border-line pl-2.5 pr-1 font-mono text-xs"
            >
              {id}
              <IconButton label={`Tirar ${id}`} onClick={() => save(saved.filter((s) => s !== id))}>
                <X size={12} />
              </IconButton>
            </span>
          ))}
        </div>
        <form
          className="flex max-w-[420px] gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            add(text)
            setText('')
          }}
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="e-mail ou nome, ex.: joao5142"
            aria-label="Adicionar e-mail ou nome do git"
            className={`${FIELD} font-mono text-xs`}
          />
          <Button size="sm" type="submit" icon={<Plus size={13} />} disabled={!text.trim()}>
            Adicionar
          </Button>
        </form>
        <div>
          <Button
            size="sm"
            variant="ghost"
            icon={<Search size={13} />}
            disabled={loading || (status?.settings.readRoots.length ?? 0) === 0}
            onClick={() => void findAuthors()}
          >
            {loading ? 'Procurando nos repositórios…' : 'Ver autores dos repositórios'}
          </Button>
        </div>
        {error && <p className="text-xs text-danger">{error}</p>}
        {authors && (
          <div className="flex flex-col gap-1 rounded-lg border border-line p-2">
            {authors.length === 0 && (
              <span className="text-xs text-ink-faint">Nenhum commit nos últimos 90 dias.</span>
            )}
            {authors.map((a) => {
              const mine = has(a.email)
              return (
                <div key={a.email} className="flex min-w-0 items-center gap-2 text-xs">
                  <span className="font-semibold">{a.author}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-ink-muted" title={a.email}>
                    {a.email}
                  </span>
                  <span className="text-ink-faint">{a.commits} commits</span>
                  <Button size="sm" variant="ghost" disabled={mine} onClick={() => add(a.email)}>
                    {mine ? 'É você' : 'Sou eu'}
                  </Button>
                </div>
              )
            })}
            <span className="text-xs text-ink-faint">
              Últimos 90 dias, em todos os repositórios liberados.
            </span>
          </div>
        )}
        <p className="text-xs text-ink-faint">
          Só os commits destes autores entram no levantamento das Horas. Commits feitos pela web do GitHub
          costumam usar um e-mail <code className="font-mono">…@users.noreply.github.com</code>.
        </p>
      </div>
    </SettingRow>
  )
}
