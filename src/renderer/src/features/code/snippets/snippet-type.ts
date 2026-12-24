import { guessTextLanguage } from '@/components/editor/languages'
import { highlightCode } from '@/lib/langkit/langkit'

/** Tipo de um snippet: dá a cor e o ícone do cartão. Sai do código, não da categoria digitada. */
export type SnippetType =
  'git' | 'docker' | 'sql' | 'aws' | 'node' | 'shell' | 'regex' | 'css' | 'keys' | 'code'

export const TYPE_LABEL: Record<SnippetType, string> = {
  git: 'Git',
  docker: 'Docker',
  sql: 'SQL',
  aws: 'AWS',
  node: 'Node',
  shell: 'Terminal',
  regex: 'Regex',
  css: 'CSS',
  keys: 'Atalhos',
  code: 'Código',
}

interface Source {
  category: string
  code: string
}

/** "sql,coopanest" são duas categorias. */
export const categoriesOf = (s: Pick<Source, 'category'>): string[] =>
  s.category
    .split(/[,;]/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean)

/** Categoria digitada que diz o mesmo que o tipo: não precisa de um filtro só dela. */
const SAME: Record<string, SnippetType> = {
  git: 'git',
  github: 'git',
  docker: 'docker',
  sql: 'sql',
  aws: 'aws',
  cloudwatch: 'aws',
  node: 'node',
  npm: 'node',
  shell: 'shell',
  terminal: 'shell',
  linux: 'shell',
  windows: 'shell',
  bash: 'shell',
  powershell: 'shell',
  regex: 'regex',
  css: 'css',
  vscode: 'keys',
  atalho: 'keys',
  atalhos: 'keys',
}
export const isTypeName = (category: string): boolean => category in SAME && !/linux|windows/.test(category)

const BINS: Array<[RegExp, SnippetType]> = [
  [/^(?:git|gh)$/, 'git'],
  [/^(?:docker|docker-compose|kubectl|helm)$/, 'docker'],
  [/^(?:aws|sam|cdk|eksctl)$/, 'aws'],
  [/^(?:npm|npx|pnpm|yarn|bun|node|nvm|eas|expo)$/, 'node'],
  [/^(?:psql|mysql|mysqldump|pg_dump|pg_restore|sqlite3)$/, 'sql'],
]
const SQL =
  /^(?:select|insert\s+into|update\s+\S+\s+set|delete\s+from|explain|show\s+\w+|drop\s+\w+|create\s+(?:table|index|view|database|schema|or)|alter\s+\w+|truncate|with\s+\w+\s+as|call|set\s+@)\b/i
const LOGS = /^(?:source\s+["']|fields\s+@?\w|filter\s+@?\w)/i
const KEYS = /^(?:ctrl|cmd|alt|shift|opt|option|win|f\d{1,2})\b/i
const CSS_LINE = /^(?:--)?[a-z][\w-]*\s*:\s*[^;{}]+;$/i

/** O tipo e a linguagem das cores (um `psql …` é do assunto SQL, mas é um comando de terminal). */
export function snippetType({ category, code }: Source): { type: SnippetType; lang: string } {
  const lines = code
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^(?:#|--\s|\/\/)/.test(l))
  const text = lines.join('\n')
  const cats = categoriesOf({ category })
  const says = (type: SnippetType) => cats.some((c) => SAME[c] === type)

  if (says('regex')) return { type: 'regex', lang: 'regex' }
  if (lines.length && lines.every((l) => KEYS.test(l))) return { type: 'keys', lang: 'keys' }
  if (LOGS.test(text)) return { type: 'aws', lang: 'logs' }
  if (SQL.test(text)) return { type: 'sql', lang: 'sql' }
  if (says('css') || (lines.length && lines.every((l) => CSS_LINE.test(l))))
    return { type: 'css', lang: 'css' }

  const bin = lines[0]?.replace(/^(?:\$\s+|sudo\s+)+/, '').split(/\s/)[0] ?? ''
  const byBin = BINS.find(([re]) => re.test(bin))?.[1]
  if (byBin) return { type: byBin, lang: 'shell' }

  const guess = guessTextLanguage(code, 1)
  if (guess === 'css') return { type: 'css', lang: 'css' }
  if (guess === 'sql') return { type: 'sql', lang: 'sql' }
  if (guess !== 'text' && guess !== 'shell' && !says('shell')) return { type: 'code', lang: guess }
  return { type: cats.map((c) => SAME[c]).find((t) => t && t !== 'keys') ?? 'shell', lang: 'shell' }
}

/** O que se troca antes de usar: `<container>`, `NOME_SECRET`, `novo-nome`, `"valor"`. */
const FILL =
  /&lt;[A-Za-zÀ-ú][\wÀ-ú .-]*&gt;|\b(?:NOME|SEU|SUA|MEU|MINHA|NOVO|NOVA|VALOR|YOUR)(?:[_-][A-Z\d_-]+)?\b|(?<![\w/.-])(?:nome|seu|sua|meu|minha|novo|nova|your)-[a-z][\w-]*|"(?:valor|senha|token|value)"/g

/** HTML seguro: o langkit escapa o texto, e aqui só entra uma marca em volta de pedaços dele. */
export function snippetHtml(code: string, lang: string): string {
  const html = highlightCode(code, lang) as string
  if (!['shell', 'sql', 'logs'].includes(lang)) return html
  return html.replace(/(<[^>]*>)|([^<]+)/g, (_, tag: string | undefined, text: string) =>
    tag ? tag : text.replace(FILL, (m) => `<span class="tok-fill">${m}</span>`),
  )
}
