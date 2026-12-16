import { promises as fs } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { parseEnv } from './env-file'

/** Onde o app procura o .env: na pasta do projeto (rodando com npm run dev) e na pasta de dados do app. */
export function envFiles(): string[] {
  const files = [path.join(app.getPath('userData'), '.env')]
  // Nos testes de ponta a ponta (AIO_TEST_HOME) o .env do projeto, com a chave de verdade, não é lido.
  if (!app.isPackaged && !process.env['AIO_TEST_HOME']) files.unshift(path.join(app.getAppPath(), '.env'))
  return files
}

async function readFiles(): Promise<Array<{ file: string; env: Record<string, string> }>> {
  const out: Array<{ file: string; env: Record<string, string> }> = []
  for (const file of envFiles()) {
    try {
      out.push({ file, env: parseEnv(await fs.readFile(file, 'utf8')) })
    } catch {
      // arquivo não existe
    }
  }
  return out
}

/** Variáveis dos arquivos .env do app (o primeiro arquivo que define um nome vence). Lido a cada uso: o valor não fica em memória. */
export async function readAppEnv(): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const { env } of await readFiles()) for (const [k, v] of Object.entries(env)) out[k] ??= v
  return out
}

export interface OpenRouterEnv {
  key: string | null
  baseURL: string | null
  /** De onde veio a chave: "variável de ambiente" ou o arquivo. Nunca a chave. */
  source: string | null
  /** OPENROUTER_ASSISTANT_MODEL: modelo do Assistente (vence o escolhido em Ajustes). */
  assistantModel: string | null
  /** OPENROUTER_SQL_MODEL: modelo do agente SQL. */
  sqlModel: string | null
}

/**
 * Chave e modelos do OpenRouter. A variável de ambiente do sistema vence o .env.
 * Lido a cada uso: a chave não fica guardada em memória nem vai para a interface.
 */
export async function openRouterEnv(): Promise<OpenRouterEnv> {
  const files = await readFiles()
  const pick = (name: string): { value: string; source: string } | null => {
    const fromProcess = process.env[name]?.trim()
    if (fromProcess) return { value: fromProcess, source: 'variável de ambiente' }
    for (const { file, env } of files) if (env[name]?.trim()) return { value: env[name].trim(), source: file }
    return null
  }
  const key = pick('OPENROUTER_API_KEY')
  return {
    key: key?.value ?? null,
    source: key?.source ?? null,
    baseURL: pick('OPENROUTER_BASE_URL')?.value ?? null,
    assistantModel: pick('OPENROUTER_ASSISTANT_MODEL')?.value ?? null,
    sqlModel: pick('OPENROUTER_SQL_MODEL')?.value ?? null,
  }
}
