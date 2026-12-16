import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_ASSISTANT_SETTINGS, globToRegExp, isDenied } from '../../shared/assistant'
import { AssistantSandbox, SandboxError } from './assistant-sandbox'

describe('AssistantSandbox', () => {
  let base: string
  let root: string
  let outside: string
  let trashed: string[]
  let deny: string[]
  let box: AssistantSandbox

  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'devsuite-cerca-'))
    root = path.join(base, 'Dev Suite')
    outside = path.join(base, 'fora')
    await mkdir(path.join(root, 'Notas', 'Acme'), { recursive: true })
    await mkdir(path.join(root, 'Horas', 'Acme Rio'), { recursive: true })
    await mkdir(path.join(root, '.devsuite'), { recursive: true })
    await mkdir(outside, { recursive: true })
    await writeFile(
      path.join(root, 'Notas', 'Acme', 'guia.md'),
      '# Guia PJ\nValor glosado no demonstrativo\n',
    )
    await writeFile(path.join(root, 'Notas', 'Acessos.md'), 'senha: 123')
    await writeFile(path.join(root, '.devsuite', 'config.json'), '{"backupDir":"E:\\\\x"}')
    await writeFile(path.join(root, 'Horas', 'Acme Rio', '2026-11.json'), '{"entries":[]}')
    await writeFile(path.join(outside, 'segredo.txt'), 'não era para ler')
    trashed = []
    deny = [...DEFAULT_ASSISTANT_SETTINGS.deny]
    box = new AssistantSandbox({
      getRoot: () => root,
      getDeny: () => deny,
      closedTop: ['HTTP'],
      trash: async (abs) => {
        trashed.push(abs)
        await rm(abs, { recursive: true })
      },
    })
  })
  afterEach(async () => {
    await rm(base, { recursive: true, force: true })
  })

  const outsideUntouched = async () => {
    expect(await readdir(outside)).toEqual(['segredo.txt'])
    expect(await readFile(path.join(outside, 'segredo.txt'), 'utf8')).toBe('não era para ler')
    expect(await readdir(base)).toEqual(['Dev Suite', 'fora'])
  }

  it('lê, lista e busca dentro da biblioteca', async () => {
    expect((await box.read('Notas/Acme/guia.md')).content).toContain('Valor glosado')
    expect((await box.read('Notas\\Acme\\guia.md')).path).toBe('Notas/Acme/guia.md')
    const top = await box.list('')
    expect(top.entries.map((e) => e.name)).toEqual(['Horas', 'Notas'])
    const found = await box.search('GLOSADO', 'Notas')
    expect(found.hits).toEqual([
      { path: 'Notas/Acme/guia.md', line: 2, text: 'Valor glosado no demonstrativo' },
    ])
  })

  it.each([
    '../fora/segredo.txt',
    'Notas/../../fora/segredo.txt',
    '..\\fora\\segredo.txt',
    '/etc/passwd',
    'C:\\Windows\\win.ini',
    'C:fora.txt',
    '\\\\servidor\\pasta\\x.txt',
    '~/segredo.txt',
    'Notas/guia.md:fluxo',
    'Notas/nul',
    'Notas/a\0b',
  ])('recusa caminho que tenta sair ou enganar: %s', async (bad) => {
    await expect(box.read(bad)).rejects.toBeInstanceOf(SandboxError)
    await expect(box.create(bad, 'x')).rejects.toBeInstanceOf(SandboxError)
    await expect(box.overwrite(bad, 'x')).rejects.toBeInstanceOf(SandboxError)
    await expect(box.remove(bad)).rejects.toBeInstanceOf(SandboxError)
    await expect(box.move('Notas/Acme/guia.md', bad)).rejects.toBeInstanceOf(SandboxError)
    await expect(box.move(bad, 'Notas/x.md')).rejects.toBeInstanceOf(SandboxError)
    await expect(box.makeFolder(bad)).rejects.toBeInstanceOf(SandboxError)
    await expect(box.list(bad)).rejects.toBeInstanceOf(SandboxError)
    await outsideUntouched()
    expect(trashed).toEqual([])
  })

  it('não segue atalho que aponta para fora', async () => {
    await symlink(outside, path.join(root, 'Notas', 'atalho'), 'junction')
    await expect(box.read('Notas/atalho/segredo.txt')).rejects.toThrow(/fora da biblioteca/)
    await expect(box.create('Notas/atalho/novo.md', 'x')).rejects.toThrow(/fora da biblioteca/)
    await expect(box.remove('Notas/atalho/segredo.txt')).rejects.toThrow(/fora da biblioteca/)
    await expect(box.move('Notas/Acme/guia.md', 'Notas/atalho/guia.md')).rejects.toThrow(/fora da biblioteca/)
    expect((await box.list('Notas')).entries.map((e) => e.name)).not.toContain('atalho')
    expect((await box.search('era para ler', '')).hits).toEqual([])
    await outsideUntouched()
  })

  it('atalho interno não serve para contornar as regras', async () => {
    await symlink(path.join(root, '.devsuite'), path.join(root, 'Notas', 'dados'), 'junction')
    await symlink(path.join(root, 'Notas', 'Acessos.md'), path.join(root, 'Notas', 'inocente.md'))
    await symlink(path.join(root, 'Notas'), path.join(root, 'Codigo'), 'junction')
    await expect(box.read('Notas/dados/config.json')).rejects.toThrow(/interna do app/)
    await expect(box.overwrite('Notas/dados/config.json', '{}')).rejects.toThrow(/interna do app/)
    await expect(box.read('Notas/inocente.md')).rejects.toThrow(/Nunca ler/)
    // "Codigo/Acme" é, de verdade, "Notas/Acme": vale o nome real.
    expect((await box.read('Codigo/Acme/guia.md')).path).toBe('Notas/Acme/guia.md')
    await expect(box.remove('Codigo')).rejects.toThrow(/pasta principal/)
  })

  it('.devsuite fica fora do alcance (lá está o destino do backup)', async () => {
    await expect(box.read('.devsuite/config.json')).rejects.toThrow(/interna do app/)
    await expect(box.overwrite('.DevSuite/config.json', '{}')).rejects.toThrow(/interna do app/)
    await expect(box.remove('.devsuite')).rejects.toThrow(/interna do app/)
    expect((await box.search('backupDir', '')).hits).toEqual([])
    expect(await readFile(path.join(root, '.devsuite', 'config.json'), 'utf8')).toContain('backupDir')
  })

  it('Propostas: dá para ler, não para gravar, mover nem apagar por fora', async () => {
    await mkdir(path.join(root, 'Propostas'), { recursive: true })
    await writeFile(path.join(root, 'Propostas', 'propostas.json'), '{"proposals":[]}')
    expect((await box.read('Propostas/propostas.json')).content).toContain('proposals')
    await expect(box.overwrite('Propostas/propostas.json', '{}')).rejects.toThrow(/tela de Propostas/)
    await expect(box.create('propostas/nova.json', '{}')).rejects.toThrow(/tela de Propostas/)
    await expect(box.remove('Propostas/propostas.json')).rejects.toThrow(/tela de Propostas/)
    await expect(box.move('Notas/Acme/guia.md', 'Propostas/guia.md')).rejects.toThrow(/tela de Propostas/)
    expect(await readFile(path.join(root, 'Propostas', 'propostas.json'), 'utf8')).toBe('{"proposals":[]}')
  })

  it('a pasta do cliente HTTP fica fechada para o assistente', async () => {
    await mkdir(path.join(root, 'HTTP', 'Acme'), { recursive: true })
    await writeFile(
      path.join(root, 'HTTP', 'Acme', 'guias.http'),
      'GET https://api.test/guias\nX-Chave: valor-interno',
    )
    await expect(box.read('HTTP/Acme/guias.http')).rejects.toThrow(/fora do alcance/)
    await expect(box.read('http/Acme/guias.http')).rejects.toThrow(/fora do alcance/)
    await expect(box.overwrite('HTTP/novo.http', 'GET https://x.test')).rejects.toThrow(/fora do alcance/)
    await expect(box.remove('HTTP')).rejects.toThrow(/fora do alcance/)
    expect((await box.search('valor-interno', '')).hits).toEqual([])
    expect((await box.list('')).entries.map((e) => e.name)).not.toContain('HTTP')
    expect(await readdir(path.join(root, 'HTTP', 'Acme'))).toEqual(['guias.http'])
  })

  it('"Nunca ler" vale para ler, listar, buscar e alterar', async () => {
    await expect(box.read('Notas/Acessos.md')).rejects.toThrow(/Nunca ler/)
    await expect(box.overwrite('Notas/Acessos.md', '')).rejects.toThrow(/Nunca ler/)
    await expect(box.remove('Notas/Acessos.md')).rejects.toThrow(/Nunca ler/)
    await expect(box.create('Notas/minhas senhas.md', 'x')).rejects.toThrow(/Nunca ler/)
    const listing = await box.list('Notas')
    expect(listing.entries.map((e) => e.name)).toEqual(['Acme'])
    expect(listing.hidden).toBe(1)
    expect((await box.search('senha', '')).hits).toEqual([])
    deny = ['Notas/Acme']
    await expect(box.read('Notas/Acme/guia.md')).rejects.toThrow(/Nunca ler/)
  })

  it('cria, edita e substitui, guardando a versão anterior', async () => {
    await box.create('Notas/Novas/ideia.md', '# Ideia\numa linha')
    await expect(box.create('Notas/Novas/ideia.md', 'de novo')).rejects.toThrow(/já existe/)
    await box.edit('Notas/Novas/ideia.md', 'uma linha', 'duas linhas')
    await expect(box.edit('Notas/Novas/ideia.md', 'não existe', 'x')).rejects.toThrow(/não foi encontrado/)
    await box.overwrite('Notas/Novas/ideia.md', 'tudo novo')
    expect(await readFile(path.join(root, 'Notas', 'Novas', 'ideia.md'), 'utf8')).toBe('tudo novo')
    const versions = await readdir(path.join(root, '.devsuite', 'assistente-versoes'))
    expect(versions).toHaveLength(2)
    expect(versions[0]).toMatch(/__Notas__Novas__ideia\.md$/)
  })

  it('apagar vai para a lixeira, e as pastas principais são protegidas', async () => {
    await box.remove('Notas/Acme/guia.md')
    expect(trashed).toEqual([path.join(root, 'Notas', 'Acme', 'guia.md')])
    await expect(box.remove('Notas')).rejects.toThrow(/pasta principal/)
    await expect(box.remove('')).rejects.toThrow(/raiz/)
    await expect(box.move('Notas', 'Outra')).rejects.toThrow(/pasta principal/)
    await expect(box.remove('Notas/nao-existe.md')).rejects.toThrow(/Não encontrado/)
  })

  it('move sem sobrescrever e sem sair', async () => {
    await box.create('Notas/a.md', 'a')
    await expect(box.move('Notas/a.md', 'Notas/Acme/guia.md')).rejects.toThrow(/já existe/)
    expect(await box.move('Notas/a.md', 'Notas/Arquivo/a.md')).toEqual({
      from: 'Notas/a.md',
      to: 'Notas/Arquivo/a.md',
    })
    await expect(box.move('Notas/Arquivo', 'Notas/Arquivo/dentro')).rejects.toThrow(/dentro dela mesma/)
  })

  it('arquivos das Horas só mudam pelas ferramentas de horas', async () => {
    expect((await box.read('Horas/Acme Rio/2026-11.json')).content).toContain('entries')
    await expect(box.overwrite('Horas/Acme Rio/2026-11.json', '{}')).rejects.toThrow(/ferramentas de horas/)
    await expect(box.remove('horas/Acme Rio')).rejects.toThrow(/ferramentas de horas/)
  })

  it('não cria executáveis nem arquivos enormes, e não lê binário', async () => {
    await expect(box.create('Codigo/instalar.bat', 'del /s')).rejects.toThrow(/\.bat/)
    await expect(box.move('Notas/Acme/guia.md', 'Notas/guia.ps1')).rejects.toThrow(/\.ps1/)
    await expect(box.create('Notas/grande.md', 'x'.repeat(600 * 1024))).rejects.toThrow(/grande demais/)
    await writeFile(path.join(root, 'Notas', 'foto.png'), Buffer.from([137, 80, 0, 0, 1]))
    await expect(box.read('Notas/foto.png')).rejects.toThrow(/não é um arquivo de texto/)
  })
})

describe('padrões "Nunca ler"', () => {
  it('entende *, ** e ?', () => {
    expect(globToRegExp('**/*key*').test('Notas/Devops/Keys Open Route.md')).toBe(true)
    expect(globToRegExp('**/*key*').test('keys.md')).toBe(true)
    expect(globToRegExp('Notas/*.md').test('Notas/a/b.md')).toBe(false)
    expect(globToRegExp('**/.env*').test('Codigo/api/.env.local')).toBe(true)
  })
  it('bloqueia o que está dentro de uma pasta bloqueada', () => {
    expect(isDenied('Notas/Privado/x/y.md', ['Notas/Privado'])).toBe(true)
    expect(isDenied('Notas/Publico/y.md', ['Notas/Privado'])).toBe(false)
  })
})
