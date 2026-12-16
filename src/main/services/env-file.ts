/**
 * Leitor mínimo de arquivos .env: `CHAVE=valor`, com ou sem aspas, `export` opcional
 * e comentários com #. Sem dependência externa de propósito (é pouca coisa e sensível).
 */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
    if (!match) continue
    let value = match[2].trim()
    const quote = value[0]
    if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2)
      value = value.slice(1, -1)
    else value = value.replace(/\s+#.*$/, '')
    if (value) out[match[1]] = value
  }
  return out
}
