import {
  allowedIntents,
  gateTools,
  intentInstruction,
  threadInstruction,
} from '../../shared/assistant-intent'
import { existsSync, promises as fs } from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import {
  cleanIdentities,
  normalizeAssistantSettings,
  type AssistantEvent,
  type GitAuthor,
  type AssistantSettings,
  type AssistantStatus,
  type ChatTurn,
} from '../../shared/assistant'
import { IPC } from '../../shared/ipc'
import type { AppContext } from '../app-context'
import { AssistantSandbox } from '../services/assistant-sandbox'
import { buildInstructions, createAssistantModel, runAssistant } from '../services/assistant-service'
import { ProposalRegistry } from '../services/assistant-proposals'
import { createAssistantTools } from '../services/assistant-tools'
import { findGitRepos, gitCommitsInSource } from '../services/git-repos'
import { ClaudeCodeReader } from '../services/claude-code-reader'
import { draftHoursUpdate, writeHoursUpdate } from '../services/hours-update'
import { ToolMemory } from '../services/assistant-memory'
import { hoursContext } from '../services/assistant-context'
import type { DayActivity } from '../services/hours-activity'
import {
  isoOf,
  type HoursUpdateDraft,
  type HoursUpdateSaveItem,
  type HoursUpdateSaved,
} from '../../shared/hours-update'
import { envFiles, openRouterEnv } from '../services/app-env'
import { AREA_FOLDER } from '../../shared/library'

interface Deps {
  getWindow: () => BrowserWindow | null
  ctx: AppContext
}

const SETTINGS_KEY = 'assistant-settings'
const ENV_TEMPLATE = `# Chave do OpenRouter usada pelo Assistente e pelo agente SQL do All in One Dev.
# Este arquivo fica fora do git (.gitignore) e nenhum dos dois o lê.
OPENROUTER_API_KEY=

# Modelos (opcional). Sem estas linhas:
#   Assistente  = o escolhido em Ajustes (padrão google/gemini-2.5-flash-lite)
#   Agente SQL  = anthropic/claude-sonnet-5.5, sempre com zero data retention
# OPENROUTER_ASSISTANT_MODEL=google/gemini-2.5-flash-lite
# OPENROUTER_SQL_MODEL=anthropic/claude-sonnet-5.5
`

/**
 * Canais do assistente. Tudo roda no processo principal: a interface nunca vê
 * a chave do OpenRouter nem fala com o modelo direto.
 *
 * Escrita: só na biblioteca. Leitura: biblioteca, repositórios autorizados e,
 * se ligado, o histórico do Claude Code.
 *
 * As configurações (modelo e lista "Nunca ler") ficam na pasta de dados do app,
 * FORA da biblioteca, para o próprio assistente não conseguir alterá-las.
 */
export function registerAssistantIpc({ getWindow, ctx }: Deps): void {
  let settings: AssistantSettings | null = null
  const running = new Map<string, AbortController>()
  // Alterações propostas esperando o clique do usuário (só na memória).
  const pending = new ProposalRegistry()
  const memory = new ToolMemory()

  const loadSettings = async (): Promise<AssistantSettings> => {
    if (settings) return settings
    let raw: unknown
    try {
      raw = JSON.parse((await ctx.appKv.get(SETTINGS_KEY)) ?? 'null')
    } catch {
      raw = null
    }
    settings = normalizeAssistantSettings(raw)
    return settings
  }

  /**
   * A chave do OpenRouter só vem do ambiente: variável OPENROUTER_API_KEY ou um
   * arquivo .env. Ela é lida a cada resposta, nunca vai para a interface,
   * nunca é gravada pelo app em outro lugar e nunca entra na conversa.
   */
  const readEnv = openRouterEnv

  const claudeDir = (): string | null => {
    const dir = path.join(app.getPath('home'), '.claude', 'projects')
    return existsSync(dir) ? dir : null
  }

  const status = async (): Promise<AssistantStatus> => {
    const env = await readEnv()
    return {
      settings: await loadSettings(),
      root: ctx.library.getRoot(),
      hasKey: env.key !== null,
      keySource: env.source,
      envFile: envFiles()[0],
      claudeCodeDir: claudeDir(),
      modelFromEnv: env.assistantModel,
      projects: (await ctx.projects.config()).groups.length,
    }
  }

  const saveSettings = async (next: AssistantSettings): Promise<AssistantStatus> => {
    settings = normalizeAssistantSettings(next)
    await ctx.appKv.set(SETTINGS_KEY, JSON.stringify(settings, null, 2))
    return status()
  }

  const sandbox = new AssistantSandbox({
    getRoot: () => ctx.library.getRoot(),
    getDeny: () => settings?.deny ?? normalizeAssistantSettings(null).deny,
    trash: (abs) => shell.trashItem(abs),
    // As requisições do cliente HTTP ficam fora do alcance do modelo.
    closedTop: [AREA_FOLDER.http],
  })

  ipcMain.handle(IPC.assistantStatus, () => status())

  // A interface só muda modelo, "Nunca ler" e o liga/desliga do Claude Code.
  // As pastas de leitura só entram pelo seletor de pasta abaixo, nunca por um caminho digitado.
  ipcMain.handle(IPC.assistantSaveSettings, async (_e, input) => {
    const current = await loadSettings()
    const patch = (typeof input === 'object' && input !== null ? input : {}) as Partial<AssistantSettings>
    return saveSettings({
      ...current,
      model: typeof patch.model === 'string' ? patch.model : current.model,
      deny: Array.isArray(patch.deny) ? patch.deny : current.deny,
      claudeCode: typeof patch.claudeCode === 'boolean' ? patch.claudeCode : current.claudeCode,
      gitIdentities: Array.isArray(patch.gitIdentities)
        ? cleanIdentities(patch.gitIdentities)
        : current.gitIdentities,
    })
  })

  ipcMain.handle(IPC.assistantAddReadFolder, async () => {
    const win = getWindow()
    const opts = {
      title: 'Escolher repositório ou pasta de repositórios (somente leitura)',
      properties: ['openDirectory' as const],
    }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    const dir = res.filePaths[0]
    if (res.canceled || !dir) return null

    const home = app.getPath('home')
    const inside = (parent: string, child: string): boolean => {
      const rel = path.relative(parent, child)
      return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
    }
    if (inside(dir, home))
      throw new Error('Pasta ampla demais (contém a sua pasta de usuário). Escolha a pasta do repositório.')
    if (inside(dir, ctx.library.getRoot()))
      throw new Error('Essa pasta contém a biblioteca. Escolha a pasta do repositório.')
    if (inside(dir, app.getPath('userData'))) throw new Error('Essa pasta contém os dados do app.')
    // Só repositórios: a pasta escolhida é um, ou reúne repositórios logo abaixo dela.
    // Uma pasta "da empresa" (arquivos soltos e os repositórios mais fundo) é recusada.
    if ((await findGitRepos(dir)).length === 0)
      throw new Error(
        'Nenhum repositório git nessa pasta nem nas subpastas diretas. Escolha o repositório ou a pasta que reúne os repositórios (ex.: Repositories).',
      )

    const current = await loadSettings()
    if (current.readRoots.some((r) => path.resolve(r.path) === path.resolve(dir))) return status()
    const base = path.basename(dir) || 'repo'
    let name = base
    for (let i = 2; current.readRoots.some((r) => r.name.toLowerCase() === name.toLowerCase()); i++)
      name = `${base}-${i}`
    return saveSettings({ ...current, readRoots: [...current.readRoots, { name, path: dir }] })
  })

  ipcMain.handle(IPC.assistantRemoveReadFolder, async (_e, name) => {
    const current = await loadSettings()
    return saveSettings({ ...current, readRoots: current.readRoots.filter((r) => r.name !== name) })
  })

  // Autores recentes de todas as fontes liberadas, somados (só nome, e-mail e quantidade).
  ipcMain.handle(IPC.assistantGitAuthors, async () => {
    const { readRoots } = await loadSettings()
    const until = new Date()
    const since = new Date(until.getTime() - 90 * 86_400_000)
    const iso = (d: Date) => d.toISOString().slice(0, 10)
    const total = new Map<string, GitAuthor>()
    for (const root of readRoots) {
      const r = await gitCommitsInSource(root.path, {
        since: iso(since),
        until: iso(until),
        identities: ['-'],
      }).catch(() => null)
      for (const a of r?.authors ?? []) {
        const key = a.email.toLowerCase()
        const seen = total.get(key)
        total.set(key, seen ? { ...seen, commits: seen.commits + a.commits } : { ...a })
      }
    }
    return [...total.values()].sort((a, b) => b.commits - a.commits).slice(0, 15)
  })

  /** Abre o .env no editor do sistema; cria com um modelo vazio se ainda não existir. */
  ipcMain.handle(IPC.assistantOpenEnv, async () => {
    const file = (await readEnv()).source
    const target = file && file !== 'variável de ambiente' ? file : envFiles()[0]
    if (!existsSync(target)) {
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.writeFile(target, ENV_TEMPLATE, { encoding: 'utf8', flag: 'wx' })
    }
    await shell.openPath(target)
    return target
  })

  ipcMain.handle(IPC.assistantSend, async (_e, chatId, turns) => {
    if (typeof chatId !== 'string' || !Array.isArray(turns)) throw new Error('Pedido inválido.')
    if (running.has(chatId)) throw new Error('Esta conversa já está respondendo.')
    const env = await readEnv()
    if (!env.key) throw new Error('Defina OPENROUTER_API_KEY no arquivo .env (botão "Abrir .env").')
    const { model: chosen, readRoots, claudeCode, gitIdentities } = await loadSettings()
    // OPENROUTER_ASSISTANT_MODEL no .env vence o modelo escolhido em Ajustes.
    const model = env.assistantModel ?? chosen
    const dir = claudeDir()

    const emit = (event: AssistantEvent): void => {
      const win = getWindow()
      if (win && !win.isDestroyed()) win.webContents.send(IPC.assistantEvent, { chatId, event })
    }
    const controller = new AbortController()
    running.set(chatId, controller)
    const today = new Date()
    const day = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`

    const clean = (turns as ChatTurn[]).filter(
      (t) => (t?.role === 'user' || t?.role === 'assistant') && typeof t.text === 'string',
    )
    // Alterar só o que a mensagem do usuário pediu: instrução escondida num arquivo não libera nada.
    const allowed = allowedIntents(clean)
    // Um projeto com arquivo ruim não pode impedir a conversa: sem a situação, ele usa as ferramentas.
    const situation = await hoursContext(
      ctx.hours,
      readRoots.map((r) => r.name),
      day,
    ).catch(() => '')
    const languageModel = createAssistantModel({ apiKey: env.key, model, baseURL: env.baseURL })

    // Não espera terminar: a resposta chega aos poucos pelos eventos.
    void runAssistant({
      model: languageModel,
      turns: clean,
      tools: gateTools(
        createAssistantTools({
          sandbox,
          hours: ctx.hours,
          proposals: ctx.proposals,
          projects: ctx.projects,
          today: day,
          // Cada repositório ganha a sua cerca, criada como somente leitura.
          repos: readRoots.map((r) => ({
            ...r,
            sandbox: new AssistantSandbox({
              getRoot: () => r.path,
              getDeny: () => settings?.deny ?? [],
              trash: () => Promise.reject(new Error('somente leitura')),
              readOnly: true,
            }),
          })),
          claudeCode: claudeCode && dir ? new ClaudeCodeReader(dir) : null,
          gitIdentities,
          onActivity: (activity) => emit({ type: 'activity', activity }),
          onProposal: (view, apply) => {
            // Mudanças da interface (snippets, tarefas) a própria interface aplica; o id serve só ao cartão.
            const id = pending.add(
              chatId,
              apply ?? (() => Promise.reject(new Error('Aplicado pela interface.'))),
            )
            emit({ type: 'proposal', proposal: { ...view, id } })
            return id
          },
          onQuestion: (question) => emit({ type: 'question', question }),
          readAppData: (key) => ctx.kv.get(key),
        }),
        allowed,
      ),
      instructions: [
        buildInstructions(day, {
          repos: readRoots.map((r) => r.name),
          claudeCode: claudeCode && dir !== null,
          projects: (await ctx.projects.config()).groups.length > 0,
        }),
        intentInstruction(allowed),
        threadInstruction(clean),
        situation,
      ]
        .filter(Boolean)
        .join('\n'),
      recall: memory.recall(chatId),
      onRead: (records) => memory.remember(chatId, records),
      signal: controller.signal,
      emit,
    }).finally(() => running.delete(chatId))
  })

  // ── Atualizar horas (guiado) ─────────────────────────────────────────────
  // O levantamento fica aqui: o renderer só recebe um token e nunca escolhe o que vai ao modelo.
  const updates = new Map<
    string,
    { projectId: string; projectName: string; activity: DayActivity[]; dates: Set<string>; written: boolean }
  >()
  ipcMain.handle(IPC.hoursUpdateDraft, async (_e, projectId) => {
    if (typeof projectId !== 'string' || !projectId) throw new Error('Projeto inválido.')
    const project = (await ctx.hours.getConfig()).projects.find((p) => p.id === projectId)
    if (!project) throw new Error('Projeto não encontrado.')
    const { readRoots, claudeCode, gitIdentities } = await loadSettings()
    const dir = claudeDir()
    const { draft, activity } = await draftHoursUpdate({
      hours: ctx.hours,
      project,
      today: isoOf(new Date()),
      repos: readRoots,
      claudeCode: claudeCode && dir ? new ClaudeCodeReader(dir) : null,
      gitIdentities,
    })
    const token = crypto.randomUUID()
    if (updates.size > 20) updates.delete(updates.keys().next().value as string)
    updates.set(token, {
      projectId,
      projectName: project.name,
      activity,
      dates: new Set(draft.days.map((d) => d.date)),
      written: false,
    })
    const env = await readEnv()
    return { ...draft, token, canWrite: Boolean(env.key) && draft.days.length > 0 } satisfies HoursUpdateDraft
  })
  ipcMain.handle(IPC.hoursUpdateWrite, async (_e, token) => {
    const job = typeof token === 'string' ? updates.get(token) : undefined
    if (!job) throw new Error('Este levantamento expirou. Abra "Atualizar horas" de novo.')
    const env = await readEnv()
    if (!env.key)
      throw new Error('Defina OPENROUTER_API_KEY no arquivo .env para o assistente escrever os textos.')
    const model = env.assistantModel ?? (await loadSettings()).model
    const written = await writeHoursUpdate({
      model: createAssistantModel({ apiKey: env.key, model, baseURL: env.baseURL }),
      modelName: model,
      projectName: job.projectName,
      activity: job.activity.filter((d) => job.dates.has(d.data)),
    })
    job.written = written.days.length > 0
    return written
  })
  ipcMain.handle(IPC.hoursUpdateSave, async (_e, token, items) => {
    const job = typeof token === 'string' ? updates.get(token) : undefined
    if (!job) throw new Error('Este levantamento expirou. Abra "Atualizar horas" de novo.')
    if (!Array.isArray(items) || items.length === 0 || items.length > 62) throw new Error('Nada para gravar.')
    const author = job.written ? 'assistant' : 'user'
    const errors: string[] = []
    let created = 0
    const taken = new Set<string>()
    for (const month of new Set(items.map((i) => String(i?.date ?? '').slice(0, 7))))
      if (/^\d{4}-\d{2}$/.test(month))
        for (const e of await ctx.hours.getMonth(job.projectId, month)) taken.add(e.date)
    for (const raw of items as HoursUpdateSaveItem[]) {
      const date = typeof raw?.date === 'string' ? raw.date : ''
      if (!job.dates.has(date)) {
        errors.push(`${date || '?'}: dia fora do levantamento`)
        continue
      }
      if (taken.has(date)) {
        errors.push(`${date}: já tem lançamento`)
        continue
      }
      try {
        await ctx.hours.addEntry(
          job.projectId,
          {
            date,
            kind: 'work',
            title: typeof raw.title === 'string' ? raw.title : '',
            details: typeof raw.details === 'string' ? raw.details : '',
            ...(typeof raw.duration === 'string' && raw.duration.trim() ? { minutes: raw.duration } : {}),
          },
          author,
        )
        taken.add(date)
        created++
      } catch (err) {
        errors.push(`${date}: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
    if (created > 0) updates.delete(token as string)
    return { created, errors } satisfies HoursUpdateSaved
  })

  ipcMain.handle(IPC.assistantApply, (_e, id) => pending.apply(id).finally(() => memory.invalidate()))
  ipcMain.handle(IPC.assistantUndo, (_e, id) => pending.undo(id).finally(() => memory.invalidate()))
  ipcMain.handle(IPC.assistantDiscard, (_e, id) => pending.discard(id))

  ipcMain.handle(IPC.assistantStop, (_e, chatId) => {
    if (typeof chatId === 'string') running.get(chatId)?.abort()
  })
}
