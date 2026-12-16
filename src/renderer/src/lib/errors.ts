/** Mensagem legível de um erro vindo do IPC ("Error invoking remote method ...: Error: X" -> "X"). */
export function errorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  const m = /Error: (.*)$/.exec(raw)
  return m ? m[1] : raw
}
