import {
  sqliteForbidden,
  ENV_LABEL,
  PREVIEW_HOLD_MS,
  USER_LIMITS,
  cannotPreview,
  checkSql,
  connectionLabel,
  withoutWhere,
  type HistoryKind,
  type SqlConnection,
  type SqlConnectionInput,
  type SqlEnv,
  type SqlHistoryEntry,
  type SqlResult,
} from '../../../shared/sql'
import type { AssistantActivity } from '../../../shared/assistant'
import type { SqlConnections } from './sql-connections'
import { describeDbError, openDriver, type SqlDriver } from './sql-driver'
import type { HistoryFilter, NewHistoryEntry, SqlHistory } from './sql-history'
import type { SqlSessions } from './sql-sessions'

/** Resposta de "Executar" (o mesmo formato que a tela recebe). */
export type RunOutcome =
  | { kind: 'result'; result: SqlResult; readOnly: boolean; wrote: boolean }
  | { kind: 'confirm'; reason: string; env: SqlEnv; project: string; typed: boolean; irreversible: boolean }
  | { kind: 'preview'; pendingId: string; result: SqlResult; expiresAt: number; noWhere: boolean }

/** Alteração rodando numa transação aberta, esperando você confirmar ou desfazer. */
interface Pending {
  driver: SqlDriver
  conn: SqlConnection
  historyId: string
  timer: NodeJS.Timeout
}

interface Deps {
  connections: SqlConnections
  sessions: SqlSessions
  history: SqlHistory
  /** Abre uma sessão própria para a prévia (trocado nos testes). */
  open?: typeof openDriver
  /** A prévia acabou sem decisão (tempo esgotado): avisa a tela. */
  onPendingExpired?: (pendingId: string) => void
  /** Tempo de cada prévia por ambiente (os testes encurtam). */
  holdMs?: Record<SqlEnv, number>
}

const STRUCTURE = /^\s*(CREATE|ALTER|DROP|TRUNCATE|RENAME|COMMENT)\b/i
const stripLeadingComments = (s: string): string => s.replace(/^\s*(--[^\n]*\n|\/\*[\s\S]*?\*\/)\s*/g, '')

/**
 * Regras de execução do cliente SQL, sem Electron (testável sozinho):
 * - Leitura: transação só de leitura, sempre.
 * - Alteração com o cadeado fechado: recusada.
 * - Produção: confirmação digitada antes de rodar.
 * - Com prévia: roda numa transação aberta numa sessão só dela; a tela mostra
 *   quantas linhas mudariam e você confirma ou desfaz. Sem decisão, desfaz sozinha.
 * - O que não dá para desfazer (estrutura no MySQL, VACUUM…): avisa antes.
 * Tudo vai para o histórico local, sem os resultados.
 */
export class SqlRunner {
  private readonly runs = new Map<string, { connId: string; driver?: SqlDriver }>()
  private readonly pending = new Map<string, Pending>()
  private readonly open: typeof openDriver
  private readonly holdMs: Record<SqlEnv, number>

  constructor(private readonly deps: Deps) {
    this.open = deps.open ?? openDriver
    this.holdMs = deps.holdMs ?? PREVIEW_HOLD_MS
  }

  // ------------------------------------------------------------ histórico

  private log(
    conn: SqlConnection,
    database: string,
    entry: Omit<NewHistoryEntry, 'connId' | 'connLabel' | 'env' | 'engine' | 'database'>,
  ): Promise<SqlHistoryEntry | null> {
    return this.deps.history
      .add({
        connId: conn.id,
        connLabel: connectionLabel(conn),
        env: conn.env,
        engine: conn.engine,
        database: database || conn.database,
        ...entry,
      })
      .catch(() => null)
  }

  history(filter: HistoryFilter): Promise<SqlHistoryEntry[]> {
    return this.deps.history.list(filter)
  }

  clearHistory(): Promise<void> {
    return this.deps.history.clear()
  }

  async logLock(id: string, database: string | null, note: string): Promise<void> {
    const conn = await this.deps.connections.get(id)
    await this.log(conn, database || conn.database, { ...event('cadeado', note.slice(0, 120)) })
  }

  /** Pergunta ao agente (quem pergunta é você). */
  async logQuestion(conn: SqlConnection, database: string, question: string): Promise<void> {
    await this.log(conn, database, { ...event('pergunta', question.slice(0, 600)) })
  }

  /** Cada passo do agente que terminou (sem o resultado). */
  logAgentStep(conn: SqlConnection, database: string, activity: AssistantActivity): void {
    if (activity.running || activity.kind === 'scope') return
    const rows = /^(\d+)\+? linhas/.exec(activity.detail)?.[1]
    const ms = /(\d+) ms/.exec(activity.detail)?.[1]
    void this.log(conn, database, {
      who: 'agente',
      kind: 'leitura',
      sql: activity.sql ?? null,
      note: activity.target,
      outcome: activity.ok ? 'ok' : 'erro',
      rows: rows ? Number(rows) : null,
      ms: ms ? Number(ms) : null,
      error: activity.ok ? null : activity.detail,
    })
  }

  // ------------------------------------------------------------ conexões

  async save(input: SqlConnectionInput): Promise<{ connection: SqlConnection; secure: boolean }> {
    const { connections, sessions } = this.deps
    const before = input.id ? await connections.get(input.id).catch(() => null) : null
    const saved = await connections.save(input)
    await sessions.drop(saved.connection.id)
    const c = saved.connection
    const changes = before
      ? [
          before.env !== c.env && `ambiente ${ENV_LABEL[before.env]} → ${ENV_LABEL[c.env]}`,
          (before.host !== c.host || before.port !== c.port) && 'endereço',
          before.user !== c.user && 'usuário',
          typeof input.password === 'string' && (input.password ? 'senha trocada' : 'senha esquecida'),
          before.agent !== c.agent && `agente: ${c.agent}`,
          before.lockByDefault !== c.lockByDefault && 'cadeado padrão',
          before.previewWrites !== c.previewWrites && 'prévia de alterações',
          before.ssl !== c.ssl && `SSL ${c.ssl ? 'ligado' : 'desligado'}`,
        ].filter(Boolean)
      : []
    void this.log(c, c.database, {
      ...event(
        'conexao',
        before ? `conexão editada${changes.length ? `: ${changes.join(', ')}` : ''}` : 'conexão criada',
      ),
    })
    return saved
  }

  async remove(id: string): Promise<void> {
    const conn = await this.deps.connections.get(id).catch(() => null)
    await this.deps.sessions.drop(id)
    await this.deps.connections.remove(id)
    if (conn) void this.log(conn, conn.database, { ...event('conexao', 'conexão apagada') })
  }

  // ------------------------------------------------------------ executar

  async run(
    runId: string,
    id: string,
    database: string | null,
    sql: string,
    opts: { locked?: boolean; confirmed?: boolean },
  ): Promise<RunOutcome> {
    const conn = await this.deps.connections.get(id)
    const db = database || conn.database
    const check = checkSql(sql, conn.engine)
    if (check.statements.length === 0) throw new Error('Escreva uma consulta.')
    const kind: HistoryKind = check.readOnly
      ? 'leitura'
      : check.statements.some((s) => STRUCTURE.test(stripLeadingComments(s)) || cannotPreview(s, conn.engine))
        ? 'estrutura'
        : 'alteracao'
    const base = { who: 'voce' as const, kind, sql, note: null }
    const fail = (err: unknown) => ({
      ...base,
      outcome: this.runs.has(runId) ? ('erro' as const) : ('cancelada' as const),
      rows: null,
      ms: null,
      error: err instanceof Error ? err.message : String(err),
    })

    // SQLite: outro arquivo, extensão e transação própria nunca rodam (o banco também recusa).
    const forbidden = conn.engine === 'sqlite' ? sqliteForbidden(sql) : null
    if (forbidden) {
      void this.log(conn, db, { ...base, outcome: 'recusada', rows: null, ms: null, error: forbidden })
      throw new Error(`Recusado: ${forbidden}.`)
    }

    if (!check.readOnly && opts.locked !== false) {
      void this.log(conn, db, { ...base, outcome: 'recusada', rows: null, ms: null, error: 'aba só leitura' })
      throw new Error(
        `Esta aba está só leitura e a consulta ${check.reason}. Abra o cadeado para alterar dados.`,
      )
    }

    // Leitura
    if (check.readOnly) {
      this.runs.set(runId, { connId: conn.id })
      try {
        const result = await this.deps.sessions.with(conn, db, (d) =>
          d.run(check.statements, {
            readOnly: true,
            maxRows: USER_LIMITS.rows,
            timeoutMs: USER_LIMITS.timeoutMs,
          }),
        )
        void this.log(conn, db, {
          ...base,
          outcome: 'ok',
          rows: result.rows.length,
          ms: result.ms,
          error: null,
        })
        return { kind: 'result', result, readOnly: true, wrote: false }
      } catch (err) {
        void this.log(conn, db, fail(err))
        throw err
      } finally {
        this.runs.delete(runId)
      }
    }

    // Alteração
    const noPreview = !conn.previewWrites || check.statements.some((s) => cannotPreview(s, conn.engine))
    const irreversible = conn.previewWrites && noPreview
    const needsConfirm = conn.env === 'prod' || irreversible || (noPreview && conn.env === 'staging')
    if (needsConfirm && !opts.confirmed)
      return {
        kind: 'confirm',
        reason: check.reason ?? 'altera dados',
        env: conn.env,
        project: conn.project,
        typed: conn.env === 'prod',
        irreversible: noPreview,
      }

    if (noPreview) {
      this.runs.set(runId, { connId: conn.id })
      try {
        const result = await this.deps.sessions.with(conn, db, (d) =>
          d.run(check.statements, {
            readOnly: false,
            maxRows: USER_LIMITS.rows,
            timeoutMs: USER_LIMITS.timeoutMs,
          }),
        )
        void this.log(conn, db, {
          ...base,
          outcome: 'confirmada',
          rows: result.affected,
          ms: result.ms,
          error: null,
        })
        return { kind: 'result', result, readOnly: false, wrote: true }
      } catch (err) {
        void this.log(conn, db, fail(err))
        throw err
      } finally {
        this.runs.delete(runId)
      }
    }

    // Prévia: sessão própria, para a transação aberta não se misturar com as outras abas.
    const password = await this.deps.connections.password(conn.id)
    let driver: SqlDriver
    try {
      driver = await this.open(conn, password, db || undefined)
    } catch (err) {
      // eslint-disable-next-line preserve-caught-error -- sem `cause` de propósito: o erro original pode trazer a senha; só sai a mensagem limpa
      throw new Error(describeDbError(err, password))
    }
    this.runs.set(runId, { connId: conn.id, driver })
    try {
      const result = await driver.run(check.statements, {
        readOnly: false,
        hold: true,
        maxRows: USER_LIMITS.rows,
        timeoutMs: USER_LIMITS.timeoutMs,
      })
      const entry = await this.log(conn, db, {
        ...base,
        outcome: 'pendente',
        rows: result.affected,
        ms: result.ms,
        error: null,
      })
      const hold = this.holdMs[conn.env]
      const timer = setTimeout(() => {
        void this.end(runId, 'rollback', 'expirou')
          .then(() => this.deps.onPendingExpired?.(runId))
          .catch(() => undefined)
      }, hold)
      this.pending.set(runId, { driver, conn, historyId: entry?.id ?? '', timer })
      return {
        kind: 'preview',
        pendingId: runId,
        result,
        expiresAt: Date.now() + hold,
        noWhere: check.statements.some((s) => withoutWhere(s, conn.engine)),
      }
    } catch (err) {
      await driver.close().catch(() => undefined)
      const message =
        (err as { code?: string }).code === '25001'
          ? 'Este comando não roda dentro de transação. Desligue "Alterações com prévia" nesta conexão para rodar direto.'
          : describeDbError(err, password)
      void this.log(conn, db, fail(new Error(message)))
      // eslint-disable-next-line preserve-caught-error -- sem `cause` de propósito: o erro original pode trazer a senha; só sai a mensagem limpa
      throw new Error(message)
    } finally {
      this.runs.delete(runId)
    }
  }

  /** Confirma ou desfaz a alteração em prévia. */
  finish(pendingId: string, action: 'commit' | 'rollback'): Promise<void> {
    return this.end(pendingId, action, action === 'commit' ? 'confirmada' : 'desfeita')
  }

  private async end(
    pendingId: string,
    action: 'commit' | 'rollback',
    outcome: 'confirmada' | 'desfeita' | 'expirou',
  ): Promise<void> {
    const p = this.pending.get(pendingId)
    if (!p) throw new Error('Esta alteração já foi confirmada ou desfeita.')
    this.pending.delete(pendingId)
    clearTimeout(p.timer)
    try {
      if (action === 'commit') await p.driver.commit()
      else await p.driver.rollback()
      if (p.historyId) await this.deps.history.update(p.historyId, { outcome })
    } catch (err) {
      if (p.historyId)
        await this.deps.history.update(p.historyId, { outcome: 'erro', error: describeDbError(err) })
      // eslint-disable-next-line preserve-caught-error -- sem `cause` de propósito: o erro original pode trazer a senha; só sai a mensagem limpa
      throw new Error(describeDbError(err))
    } finally {
      await p.driver.close().catch(() => undefined)
    }
  }

  /** Pede ao servidor que pare (KILL QUERY / pg_cancel_backend) e fecha a sessão. */
  async cancel(runId: string): Promise<void> {
    const run = this.runs.get(runId)
    if (!run) return
    this.runs.delete(runId)
    if (run.driver) {
      await run.driver.cancelServer().catch(() => undefined)
      await run.driver.close().catch(() => undefined)
    } else await this.deps.sessions.cancel(run.connId)
  }

  /** Ao fechar o app: desfaz as prévias abertas e fecha as sessões. */
  async shutdown(): Promise<void> {
    await Promise.all(
      [...this.pending.keys()].map((id) => this.end(id, 'rollback', 'desfeita').catch(() => undefined)),
    )
    await this.deps.sessions.closeAll()
  }
}

/** Evento sem SQL (conexão, cadeado, pergunta). */
function event(
  kind: HistoryKind,
  note: string,
): Omit<NewHistoryEntry, 'connId' | 'connLabel' | 'env' | 'engine' | 'database'> {
  return { who: 'voce', kind, sql: null, note, outcome: 'ok', rows: null, ms: null, error: null }
}
