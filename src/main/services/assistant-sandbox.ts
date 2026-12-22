import { promises as fs, type Stats } from 'node:fs'
import path from 'node:path'
import { BUILTIN_DENY, isDenied } from '../../shared/assistant'
import { REDACTED_MARK } from '../../shared/redact'
import { HOURS_FOLDER } from '../../shared/hours'
import { PROPOSALS_FOLDER } from '../../shared/proposals'
import { AREA_FOLDER, DATA_DIR, LIBRARY_AREAS, validateName } from '../../shared/library'

/**
 * A cerca do assistente. TODA leitura e escrita pedida pelo modelo passa por
 * aqui, e só por aqui; as ferramentas não tocam no disco por outro caminho.
 *
 * Garantias (cada uma tem teste em `assistant-sandbox.test.ts`):
 *  1. Só caminhos relativos à biblioteca. Absolutos, `..`, letra de unidade,
 *     `~`, UNC e fluxos alternativos (`arquivo:fluxo`) são recusados.
 *  2. Depois de montar o caminho, o destino REAL (seguindo atalhos e junções)
 *     precisa continuar dentro da biblioteca.
 *  3. `.devsuite` é intocável: lá ficam a configuração do backup e os dados do app.
 *  4. O que está em "Nunca ler" não é lido, listado nem alterado.
 *  5. A raiz e as pastas principais (Notas, Codigo…) não podem ser apagadas nem movidas.
 *  6. Apagar manda para a lixeira; antes de sobrescrever, a versão anterior é guardada.
 *  7. Não cria arquivos que o Windows executa com dois cliques.
 *  8. Arquivos de ambiente (.env), chaves e o interior do .git nunca são lidos (bloqueio fixo).
 *  9. Uma cerca criada como `readOnly` recusa toda escrita.
 * 10. Horas/ e Propostas/ só mudam pelas ferramentas próprias; dá para ler.
 * 11. As pastas de `closedTop` (HTTP, na biblioteca) não são lidas, listadas nem alteradas.
 */

export class SandboxError extends Error {}

export interface SandboxOptions {
  getRoot: () => string
  /** Padrões "Nunca ler" (vêm das configurações do app, fora da biblioteca). */
  getDeny: () => readonly string[]
  /** Manda para a lixeira do sistema. Injetado para o serviço não depender do Electron. */
  trash: (absolutePath: string) => Promise<void>
  /**
   * Cerca somente leitura (repositórios, histórico do Claude Code): criar,
   * editar, mover e apagar são recusados aqui dentro, aconteça o que acontecer.
   */
  readOnly?: boolean
  /**
   * Pastas do primeiro nível que ficam fechadas para o assistente, como se não
   * existissem (garantia 11). Na biblioteca: a pasta do cliente HTTP.
   */
  closedTop?: readonly string[]
}

export interface SandboxEntry {
  name: string
  kind: 'file' | 'folder'
  size: number
  modified: string
}

export interface SearchHit {
  path: string
  line: number
  text: string
}

const MAX_READ_BYTES = 256 * 1024
const MAX_WRITE_BYTES = 512 * 1024
const MAX_LIST = 500
const MAX_SEARCH_FILES = 3000
const MAX_SEARCH_FILE_BYTES = 1024 * 1024
const MAX_HITS = 40
const VERSIONS_DIR = 'assistente-versoes'
const MAX_VERSIONS = 100

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
const EXECUTABLE = new Set([
  'exe', 'bat', 'cmd', 'com', 'scr', 'msi', 'msp', 'lnk', 'url', 'ps1', 'psm1', 'vbs', 'vbe',
  'wsf', 'wsh', 'hta', 'dll', 'reg', 'jar', 'cpl', 'pif', 'scf',
]) // prettier-ignore

/** Pastas que não vale a pena listar nem vasculhar em repositórios. */
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'out',
  'build',
  'vendor',
  '.next',
  'target',
  'coverage',
  '.venv',
])

/** Pastas que só mudam pelas ferramentas próprias (dá para ler, não para gravar por fora). */
const TOOL_ONLY: Record<string, string> = {
  [HOURS_FOLDER.toLowerCase()]:
    'Os arquivos das Horas só mudam pelas ferramentas de horas (horas_adicionar, horas_editar, horas_excluir).',
  [PROPOSALS_FOLDER.toLowerCase()]:
    'As propostas só mudam pela tela de Propostas. Você pode criar um rascunho novo com propostas_criar_rascunho.',
}

const PROTECTED_TOP = new Set(
  [...LIBRARY_AREAS.map((a) => AREA_FOLDER[a]), HOURS_FOLDER, PROPOSALS_FOLDER].map((n) => n.toLowerCase()),
)

function isInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

export class AssistantSandbox {
  constructor(private readonly options: SandboxOptions) {}

  /** Garantias 3 e 11: `.devsuite` e as pastas fechadas do primeiro nível. */
  private closed(top: string | undefined): string | null {
    const name = (top ?? '').toLowerCase()
    if (!name) return null
    if (name === DATA_DIR) return 'A pasta .devsuite é interna do app e fica fora do alcance do assistente.'
    if (this.options.closedTop?.some((c) => c.toLowerCase() === name))
      return `A pasta "${top}" fica fora do alcance do assistente.`
    return null
  }

  /** Lista "Nunca ler" do usuário mais os bloqueios fixos (garantia 8). */
  private deny(): string[] {
    return [...BUILTIN_DENY, ...this.options.getDeny()]
  }

  /** Garantia 1: transforma o texto do modelo em segmentos seguros, ou recusa. */
  private segments(input: unknown): string[] {
    if (typeof input !== 'string') throw new SandboxError('Caminho inválido.')
    if (input.includes('\0')) throw new SandboxError('Caminho inválido.')
    const raw = input.trim().replace(/\\/g, '/')
    if (raw.startsWith('/') || raw.startsWith('~') || /^[a-zA-Z]:/.test(raw)) {
      throw new SandboxError('Use um caminho relativo à biblioteca, por exemplo "Notas/ideias.md".')
    }
    const parts = raw.split('/').filter((p) => p !== '' && p !== '.')
    for (const part of parts) {
      if (part === '..') throw new SandboxError('Não é permitido sair da biblioteca ("..").')
      if (validateName(part) !== null || RESERVED.test(part)) {
        throw new SandboxError(`Nome não permitido: "${part}".`)
      }
    }
    const closed = this.closed(parts[0])
    if (closed) throw new SandboxError(closed)
    return parts
  }

  /**
   * Garantias 1 a 4. Devolve o caminho relativo CANÔNICO (o nome real em disco,
   * depois de seguir atalhos e nomes curtos do Windows como `DEVSUI~1`) e o absoluto.
   * As regras são conferidas duas vezes: no texto pedido e no caminho real.
   */
  private async locate(input: unknown): Promise<{ rel: string; abs: string }> {
    const parts = this.segments(input)
    const deny = this.deny()
    const denied = (rel: string): SandboxError =>
      new SandboxError(`"${rel}" está na lista "Nunca ler" e não pode ser acessado.`)
    if (isDenied(parts.join('/'), deny)) throw denied(parts.join('/'))

    const root = path.resolve(this.options.getRoot())
    const requested = path.join(root, ...parts)
    if (!isInside(root, requested)) throw new SandboxError('Caminho fora da biblioteca.')

    // Garantia 2: resolve o trecho que já existe e exige que ele fique dentro da biblioteca.
    const realRoot = await fs.realpath(root)
    let existing = requested
    let real: string
    for (;;) {
      try {
        real = await fs.realpath(existing)
        break
      } catch {
        const parent = path.dirname(existing)
        if (parent === existing) throw new SandboxError('Caminho fora da biblioteca.')
        existing = parent
      }
    }
    if (!isInside(realRoot, real)) {
      throw new SandboxError('Esse caminho leva para fora da biblioteca (atalho ou junção).')
    }
    const abs = path.join(real, path.relative(existing, requested))
    const rel = path.relative(realRoot, abs).split(path.sep).join('/')
    const closedReal = this.closed(rel.split('/')[0])
    if (closedReal) throw new SandboxError(closedReal)
    if (isDenied(rel, deny)) throw denied(rel)
    return { rel, abs }
  }

  /** Regras extras para quem vai alterar algo. */
  private async locateForWrite(
    input: unknown,
    action: 'conteúdo' | 'estrutura',
  ): Promise<{ rel: string; abs: string }> {
    if (this.options.readOnly) throw new SandboxError('Esta pasta é somente leitura para o assistente.')
    const found = await this.locate(input)
    const parts = found.rel.split('/').filter(Boolean)
    if (parts.length === 0) throw new SandboxError('A raiz da biblioteca não pode ser alterada.')
    const toolOnly = TOOL_ONLY[parts[0].toLowerCase()]
    if (toolOnly) throw new SandboxError(toolOnly)
    if (action === 'estrutura' && parts.length === 1 && PROTECTED_TOP.has(parts[0].toLowerCase())) {
      throw new SandboxError(`A pasta principal "${parts[0]}" não pode ser apagada nem movida.`)
    }
    return found
  }

  private static assertWritableFile(rel: string, content: string): void {
    if (content.includes(REDACTED_MARK)) {
      throw new SandboxError(
        'O texto contém um segredo ocultado ([OCULTADO…]). Gravar isso apagaria o valor real: altere só o trecho necessário com editar_trecho.',
      )
    }
    const ext = path.extname(rel).slice(1).toLowerCase()
    if (EXECUTABLE.has(ext)) throw new SandboxError(`Arquivos .${ext} não podem ser criados pelo assistente.`)
    if (Buffer.byteLength(content, 'utf8') > MAX_WRITE_BYTES) {
      throw new SandboxError('Conteúdo grande demais (limite de 512 KB por arquivo).')
    }
  }

  private async stat(abs: string): Promise<Stats | null> {
    try {
      return await fs.stat(abs)
    } catch {
      return null
    }
  }

  // ------------------------------------------------------------ leitura

  /** Confere o caminho e devolve onde o arquivo está, para quem precisa ler aos poucos (arquivos grandes). */
  async locateFile(input: unknown): Promise<{ rel: string; abs: string; size: number }> {
    const { rel, abs } = await this.locate(input)
    const stat = await this.stat(abs)
    if (!stat?.isFile()) throw new SandboxError(`Arquivo não encontrado: "${rel}".`)
    return { rel, abs, size: stat.size }
  }

  async list(input: unknown): Promise<{ path: string; entries: SandboxEntry[]; hidden: number }> {
    const { rel, abs } = await this.locate(input ?? '')
    const stat = await this.stat(abs)
    if (!stat?.isDirectory()) throw new SandboxError(`Pasta não encontrada: "${rel || '(raiz)'}".`)
    const deny = this.deny()
    const entries: SandboxEntry[] = []
    let hidden = 0
    for (const dirent of await fs.readdir(abs, { withFileTypes: true })) {
      const childRel = rel ? `${rel}/${dirent.name}` : dirent.name
      if (!rel && this.closed(dirent.name)) continue
      if (dirent.isDirectory() && dirent.name === '.git') continue
      if (dirent.isSymbolicLink() || isDenied(childRel, deny)) {
        hidden++
        continue
      }
      if (!dirent.isDirectory() && !dirent.isFile()) continue
      const s = await this.stat(path.join(abs, dirent.name))
      if (!s) continue
      entries.push({
        name: dirent.name,
        kind: dirent.isDirectory() ? 'folder' : 'file',
        size: dirent.isDirectory() ? 0 : s.size,
        modified: s.mtime.toISOString().slice(0, 10),
      })
      if (entries.length >= MAX_LIST) break
    }
    entries.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'folder' ? -1 : 1))
    return { path: rel, entries, hidden }
  }

  async read(input: unknown): Promise<{ path: string; content: string; bytes: number; truncated: boolean }> {
    const { rel, abs } = await this.locate(input)
    const stat = await this.stat(abs)
    if (!stat?.isFile()) throw new SandboxError(`Arquivo não encontrado: "${rel}".`)
    const handle = await fs.open(abs, 'r')
    try {
      const buffer = Buffer.alloc(Math.min(stat.size, MAX_READ_BYTES))
      await handle.read(buffer, 0, buffer.length, 0)
      if (buffer.includes(0)) throw new SandboxError(`"${rel}" não é um arquivo de texto.`)
      return {
        path: rel,
        content: buffer.toString('utf8'),
        bytes: stat.size,
        truncated: stat.size > MAX_READ_BYTES,
      }
    } finally {
      await handle.close()
    }
  }

  /** Procura um texto (sem diferenciar maiúsculas) nos arquivos de texto de uma pasta. */
  async search(
    text: unknown,
    folder: unknown,
  ): Promise<{ hits: SearchHit[]; filesSearched: number; more: boolean }> {
    if (typeof text !== 'string' || text.trim().length < 2)
      throw new SandboxError('Informe ao menos 2 letras para buscar.')
    const needle = text.trim().toLowerCase()
    const start = await this.locate(folder ?? '')
    const deny = this.deny()
    const hits: SearchHit[] = []
    let filesSearched = 0
    let more = false

    const walk = async (rel: string, abs: string): Promise<void> => {
      let dirents
      try {
        dirents = await fs.readdir(abs, { withFileTypes: true })
      } catch {
        return
      }
      for (const dirent of dirents) {
        if (hits.length >= MAX_HITS || filesSearched >= MAX_SEARCH_FILES) {
          more = true
          return
        }
        const childRel = rel ? `${rel}/${dirent.name}` : dirent.name
        if (dirent.isSymbolicLink() || isDenied(childRel, deny)) continue
        if (!rel && this.closed(dirent.name)) continue
        const childAbs = path.join(abs, dirent.name)
        if (dirent.isDirectory()) {
          if (!SKIP_DIRS.has(dirent.name)) await walk(childRel, childAbs)
        }
        if (dirent.isFile()) {
          const stat = await this.stat(childAbs)
          if (!stat || stat.size > MAX_SEARCH_FILE_BYTES) continue
          const buffer = await fs.readFile(childAbs)
          if (buffer.includes(0)) continue
          filesSearched++
          const lines = buffer.toString('utf8').split(/\r?\n/)
          for (let i = 0; i < lines.length && hits.length < MAX_HITS; i++) {
            if (lines[i].toLowerCase().includes(needle)) {
              hits.push({ path: childRel, line: i + 1, text: lines[i].trim().slice(0, 200) })
            }
          }
          if (dirent.name.toLowerCase().includes(needle) && !hits.some((h) => h.path === childRel)) {
            hits.push({ path: childRel, line: 0, text: '(nome do arquivo)' })
          }
        }
      }
    }
    const stat = await this.stat(start.abs)
    if (!stat?.isDirectory()) throw new SandboxError(`Pasta não encontrada: "${start.rel}".`)
    await walk(start.rel, start.abs)
    return { hits, filesSearched, more }
  }

  // ------------------------------------------------------------ escrita

  /** Garantia 6: guarda a versão atual em `.devsuite/assistente-versoes` antes de mudar o arquivo. */
  private async keepVersion(rel: string, abs: string): Promise<void> {
    const dir = path.join(this.options.getRoot(), DATA_DIR, VERSIONS_DIR)
    await fs.mkdir(dir, { recursive: true })
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    await fs.copyFile(abs, path.join(dir, `${stamp}__${rel.replace(/\//g, '__')}`))
    const names = (await fs.readdir(dir)).sort()
    for (const old of names.slice(0, Math.max(0, names.length - MAX_VERSIONS))) {
      await fs.rm(path.join(dir, old), { force: true })
    }
  }

  private async writeAtomic(abs: string, content: string): Promise<void> {
    await fs.mkdir(path.dirname(abs), { recursive: true })
    const tmp = `${abs}.${process.pid}.tmp`
    await fs.writeFile(tmp, content, 'utf8')
    await fs.rename(tmp, abs)
  }

  // Cada alteração tem um "conferir" que valida tudo sem mexer no disco: o
  // assistente propõe com ele (o cartão mostra o resultado) e o app só grava
  // depois do clique, chamando o método que altera (que confere tudo de novo).

  /** Confere a criação de um arquivo novo, sem gravar. */
  async checkCreate(input: unknown, content: unknown): Promise<{ path: string; bytes: number }> {
    const { rel, abs } = await this.locateForWrite(input, 'conteúdo')
    if (typeof content !== 'string') throw new SandboxError('Conteúdo inválido.')
    AssistantSandbox.assertWritableFile(rel, content)
    if (await this.stat(abs)) throw new SandboxError(`"${rel}" já existe. Use editar ou substituir.`)
    return { path: rel, bytes: Buffer.byteLength(content, 'utf8') }
  }

  /** Cria um arquivo novo. Falha se já existir (para não sobrescrever sem querer). */
  async create(input: unknown, content: unknown): Promise<{ path: string; bytes: number }> {
    const checked = await this.checkCreate(input, content)
    const { abs } = await this.locateForWrite(checked.path, 'conteúdo')
    await this.writeAtomic(abs, content as string)
    return checked
  }

  /** Confere a troca de todo o conteúdo; devolve o texto atual para o cartão mostrar o antes e depois. */
  async checkOverwrite(
    input: unknown,
    content: unknown,
  ): Promise<{ path: string; bytes: number; before: string }> {
    const { rel, abs } = await this.locateForWrite(input, 'conteúdo')
    if (typeof content !== 'string') throw new SandboxError('Conteúdo inválido.')
    AssistantSandbox.assertWritableFile(rel, content)
    if (!(await this.stat(abs))?.isFile()) throw new SandboxError(`Arquivo não encontrado: "${rel}".`)
    const current = await this.read(rel)
    if (current.truncated) throw new SandboxError('Arquivo grande demais para substituir pelo assistente.')
    return { path: rel, bytes: Buffer.byteLength(content, 'utf8'), before: current.content }
  }

  /** Troca todo o conteúdo de um arquivo existente. */
  async overwrite(input: unknown, content: unknown): Promise<{ path: string; bytes: number }> {
    const { rel, abs } = await this.locateForWrite(input, 'conteúdo')
    if (typeof content !== 'string') throw new SandboxError('Conteúdo inválido.')
    AssistantSandbox.assertWritableFile(rel, content)
    if (!(await this.stat(abs))?.isFile()) throw new SandboxError(`Arquivo não encontrado: "${rel}".`)
    await this.keepVersion(rel, abs)
    await this.writeAtomic(abs, content)
    return { path: rel, bytes: Buffer.byteLength(content, 'utf8') }
  }

  /** Confere a troca de um trecho e devolve o texto antes e depois, sem gravar. */
  async checkEdit(
    input: unknown,
    find: unknown,
    replace: unknown,
  ): Promise<{ path: string; before: string; after: string }> {
    if (typeof find !== 'string' || !find || typeof replace !== 'string')
      throw new SandboxError('Trecho inválido.')
    const { rel } = await this.locateForWrite(input, 'conteúdo')
    const current = await this.read(rel)
    if (current.truncated) throw new SandboxError('Arquivo grande demais para editar por trecho.')
    const count = current.content.split(find).length - 1
    if (count === 0)
      throw new SandboxError('O trecho a trocar não foi encontrado. Leia o arquivo e copie o trecho exato.')
    if (count > 1)
      throw new SandboxError(`O trecho aparece ${count} vezes. Inclua mais contexto para ficar único.`)
    const after = current.content.replace(find, () => replace)
    AssistantSandbox.assertWritableFile(rel, after)
    return { path: rel, before: current.content, after }
  }

  /** Troca um trecho exato, que precisa aparecer uma única vez no arquivo. */
  async edit(input: unknown, find: unknown, replace: unknown): Promise<{ path: string }> {
    const { path: rel, after } = await this.checkEdit(input, find, replace)
    const { abs } = await this.locateForWrite(rel, 'conteúdo')
    await this.keepVersion(rel, abs)
    await this.writeAtomic(abs, after)
    return { path: rel }
  }

  async checkFolder(input: unknown): Promise<{ path: string }> {
    const { rel, abs } = await this.locateForWrite(input, 'conteúdo')
    if (await this.stat(abs)) throw new SandboxError(`"${rel}" já existe.`)
    return { path: rel }
  }

  async makeFolder(input: unknown): Promise<{ path: string }> {
    const { path: rel } = await this.checkFolder(input)
    const { abs } = await this.locateForWrite(rel, 'conteúdo')
    await fs.mkdir(abs, { recursive: true })
    return { path: rel }
  }

  /** Confere mover ou renomear, sem mexer. */
  async checkMove(from: unknown, to: unknown): Promise<{ from: string; to: string; isDir: boolean }> {
    const source = await this.locateForWrite(from, 'estrutura')
    const target = await this.locateForWrite(to, 'conteúdo')
    const stat = await this.stat(source.abs)
    if (!stat) throw new SandboxError(`Não encontrado: "${source.rel}".`)
    if (await this.stat(target.abs)) throw new SandboxError(`"${target.rel}" já existe.`)
    if (isInside(source.abs, target.abs))
      throw new SandboxError('Não dá para mover uma pasta para dentro dela mesma.')
    if (stat.isFile()) AssistantSandbox.assertWritableFile(target.rel, '')
    return { from: source.rel, to: target.rel, isDir: stat.isDirectory() }
  }

  /** Move ou renomeia dentro da biblioteca. Nunca sobrescreve o destino. */
  async move(from: unknown, to: unknown): Promise<{ from: string; to: string }> {
    const checked = await this.checkMove(from, to)
    const source = await this.locateForWrite(checked.from, 'estrutura')
    const target = await this.locateForWrite(checked.to, 'conteúdo')
    await fs.mkdir(path.dirname(target.abs), { recursive: true })
    await fs.rename(source.abs, target.abs)
    return { from: checked.from, to: checked.to }
  }

  /** Confere o que vai para a lixeira, sem apagar. */
  async checkRemove(
    input: unknown,
  ): Promise<{ path: string; isDir: boolean; bytes: number; modified: number }> {
    const { rel, abs } = await this.locateForWrite(input, 'estrutura')
    const stat = await this.stat(abs)
    if (!stat) throw new SandboxError(`Não encontrado: "${rel}".`)
    return { path: rel, isDir: stat.isDirectory(), bytes: stat.size, modified: stat.mtimeMs }
  }

  /** Manda arquivo ou pasta para a lixeira do sistema (dá para recuperar). */
  async remove(input: unknown): Promise<{ path: string }> {
    const { rel, abs } = await this.locateForWrite(input, 'estrutura')
    if (!(await this.stat(abs))) throw new SandboxError(`Não encontrado: "${rel}".`)
    await this.options.trash(abs)
    return { path: rel }
  }
}
