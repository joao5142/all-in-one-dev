import { isLoopbackHost } from '@shared/net'
import type { SqlConnection, SqlEngine, SqlEnv } from '@shared/sql'

/** Cor do ambiente: bolinha na lateral, nas abas e no diálogo. */
export const ENV_DOT: Record<SqlEnv, string> = {
  local: 'bg-ink-faint',
  dev: 'bg-ok',
  staging: 'bg-warn',
  prod: 'bg-danger',
}

export const ENV_PILL: Record<SqlEnv, string> = {
  local: 'bg-surface-2 text-ink-muted',
  dev: 'bg-ok/12 text-ok',
  staging: 'bg-warn/15 text-warn',
  prod: 'bg-danger/12 text-danger',
}

/** Blocos ```sql da resposta, para abrir no editor. */
export function sqlBlocks(text: string): string[] {
  return [...text.matchAll(/```(?:sql|mysql|postgres(?:ql)?)\s*\n([\s\S]*?)```/gi)]
    .map((m) => m[1].trim())
    .filter(Boolean)
}

/** Conexão de homologação/produção fora desta máquina sem SSL. */
export const isInsecure = (c: { env: SqlEnv; ssl: boolean; host: string; engine?: SqlEngine }): boolean =>
  c.engine !== 'sqlite' && (c.env === 'prod' || c.env === 'staging') && !c.ssl && !isLoopbackHost(c.host)

/** Nome de tabela/coluna pronto para o SQL: só põe aspas quando precisa (`crase` no MySQL, "aspas" no PostgreSQL). */
export const quote = (conn: SqlConnection, name: string): string =>
  name
    .split('.')
    .map((part) =>
      /^[a-z_][a-z0-9_]*$/i.test(part) ? part : conn.engine === 'mysql' ? `\`${part}\`` : `"${part}"`,
    )
    .join('.')

/** Cartões fixos de "Nova conexão": os tipos que o app abre de verdade. */
export const ENGINE_CARDS: { engine: SqlEngine; sub: string }[] = [
  { engine: 'mysql', sub: 'e MariaDB' },
  { engine: 'postgres', sub: 'servidor' },
  { engine: 'sqlite', sub: 'arquivo local' },
]

/**
 * O que aparece em "Outros…": bancos que conversam pelo mesmo protocolo de um
 * dos cartões (escolher um deles marca esse cartão) e os que ainda não existem.
 */
export const OTHER_DATABASES: { name: string; sub: string; engine: SqlEngine | null }[] = [
  { name: 'MariaDB', sub: 'usa a opção MySQL', engine: 'mysql' },
  { name: 'Amazon RDS / Aurora MySQL', sub: 'usa a opção MySQL', engine: 'mysql' },
  { name: 'Amazon RDS / Aurora PostgreSQL', sub: 'usa a opção PostgreSQL', engine: 'postgres' },
  { name: 'Supabase', sub: 'usa a opção PostgreSQL', engine: 'postgres' },
  { name: 'Neon', sub: 'usa a opção PostgreSQL', engine: 'postgres' },
  { name: 'SQL Server', sub: 'Microsoft', engine: null },
]
