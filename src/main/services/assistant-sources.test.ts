import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AssistantSandbox } from './assistant-sandbox'
import { ClaudeCodeReader } from './claude-code-reader'
import { gitCommits } from './git-log'

describe('fontes somente leitura do assistente', () => {
  let base: string
  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'devsuite-fontes-'))
  })
  afterEach(async () => {
    await rm(base, { recursive: true, force: true })
  })

  it('repositório: lê e busca, pula node_modules/.git, nunca lê .env e recusa toda escrita', async () => {
    const repo = path.join(base, 'aplicacao')
    await mkdir(path.join(repo, 'src'), { recursive: true })
    await mkdir(path.join(repo, 'node_modules', 'lib'), { recursive: true })
    await mkdir(path.join(repo, '.git'), { recursive: true })
    await writeFile(path.join(repo, 'src', 'guia.ts'), 'export const glosa = 1')
    await writeFile(path.join(repo, 'node_modules', 'lib', 'index.js'), 'glosa em dependência')
    await writeFile(path.join(repo, '.git', 'config'), 'url = https://user:tok@github.com/x')
    await writeFile(path.join(repo, '.env'), 'OPENROUTER_API_KEY=sk-or-v1-segredo')
    await writeFile(path.join(repo, '.env.local'), 'DB_PASSWORD=abc')
    const box = new AssistantSandbox({
      getRoot: () => repo,
      getDeny: () => [],
      trash: async () => undefined,
      readOnly: true,
    })

    expect((await box.read('src/guia.ts')).content).toContain('glosa')
    expect((await box.list('')).entries.map((e) => e.name)).toEqual(['node_modules', 'src'])
    expect((await box.search('glosa', '')).hits.map((h) => h.path)).toEqual(['src/guia.ts'])
    for (const secret of ['.env', '.env.local', '.git/config']) {
      await expect(box.read(secret)).rejects.toThrow(/Nunca ler/)
    }
    await expect(box.create('src/novo.ts', 'x')).rejects.toThrow(/somente leitura/)
    await expect(box.overwrite('src/guia.ts', 'x')).rejects.toThrow(/somente leitura/)
    await expect(box.edit('src/guia.ts', 'glosa', 'x')).rejects.toThrow(/somente leitura/)
    await expect(box.remove('src/guia.ts')).rejects.toThrow(/somente leitura/)
    await expect(box.move('src/guia.ts', 'src/b.ts')).rejects.toThrow(/somente leitura/)
    await expect(box.makeFolder('nova')).rejects.toThrow(/somente leitura/)
    expect(await readFile(path.join(repo, 'src', 'guia.ts'), 'utf8')).toBe('export const glosa = 1')
  })

  it('git: lista commits do período com argumentos conferidos', async () => {
    const repo = path.join(base, 'repo')
    await mkdir(repo)
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', repo, '-c', 'user.name=João', '-c', 'user.email=j@x.dev', ...args], {
        env: {
          ...process.env,
          GIT_AUTHOR_DATE: '2026-11-10T12:00:00',
          GIT_COMMITTER_DATE: '2026-11-10T12:00:00',
        },
      })
    git('init', '-q')
    await writeFile(path.join(repo, 'a.txt'), 'a')
    git('add', '.')
    git('commit', '-q', '-m', 'fix: valor glosado no demonstrativo')

    const november = await gitCommits(repo, { since: '2026-11-01', until: '2026-11-30' })
    expect(november.commits).toHaveLength(1)
    expect(november.commits[0]).toMatchObject({
      date: '2026-11-10',
      author: 'João',
      message: 'fix: valor glosado no demonstrativo',
    })
    expect((await gitCommits(repo, { since: '2026-12-01', until: '2026-12-31' })).commits).toEqual([])
    expect(() => gitCommits(repo, { since: '2026-11-01; rm -rf /', until: '2026-11-30' })).toThrow(
      /AAAA-MM-DD/,
    )
    expect(() =>
      gitCommits(repo, { since: '2026-11-01', until: '2026-11-30', author: '--output=/tmp/x' }),
    ).toThrow(/Autor/)
    expect(() => gitCommits(repo, { since: '2026-11-01', until: '2026-11-30', author: '$(x)' })).toThrow(
      /Autor/,
    )
    await expect(gitCommits(base, { since: '2026-11-01', until: '2026-11-30' })).rejects.toThrow(
      /repositório git/,
    )
  })

  it('Claude Code: lista sessões do período e resume pedidos, respostas e arquivos editados', async () => {
    const dir = path.join(base, 'projects')
    await mkdir(path.join(dir, 'D--repos-aplicacao'), { recursive: true })
    const line = (o: unknown) => JSON.stringify(o)
    await writeFile(
      path.join(dir, 'D--repos-aplicacao', 'sessao-1.jsonl'),
      [
        line({ type: 'summary', summary: 'x' }),
        line({
          type: 'user',
          timestamp: '2026-11-10T13:00:00Z',
          cwd: 'D:\\repos\\aplicacao',
          message: { content: 'Corrija o valor glosado no demonstrativo' },
        }),
        line({
          type: 'assistant',
          timestamp: '2026-11-10T13:01:00Z',
          message: {
            content: [
              { type: 'text', text: 'Ajustei o cálculo.' },
              { type: 'tool_use', name: 'Edit', input: { file_path: 'D:\\repos\\aplicacao\\src\\guia.ts' } },
            ],
          },
        }),
        line({
          type: 'user',
          timestamp: '2026-11-10T13:02:00Z',
          message: { content: [{ type: 'tool_result', content: 'SAIDA ENORME DA FERRAMENTA' }] },
        }),
        line({ type: 'user', isMeta: true, message: { content: 'meta' } }),
        'linha quebrada {',
      ].join('\n'),
    )
    const reader = new ClaudeCodeReader(dir)
    const { sessions } = await reader.listSessions({
      since: '2026-01-01',
      until: '2026-12-31',
      project: 'aplicacao',
    })
    expect(sessions).toHaveLength(1)
    expect(sessions[0]).toMatchObject({
      file: 'D--repos-aplicacao/sessao-1.jsonl',
      cwd: 'D:\\repos\\aplicacao',
      started: '2026-11-10',
      firstRequest: 'Corrija o valor glosado no demonstrativo',
    })
    expect((await reader.listSessions({ since: '2026-01-01', until: '2026-10-31' })).sessions).toEqual([])

    const session = await reader.readSession('D--repos-aplicacao/sessao-1.jsonl')
    expect(session.transcript).toContain('Pedido: Corrija o valor glosado')
    expect(session.transcript).toContain('Claude: Ajustei o cálculo.')
    expect(session.transcript).not.toContain('SAIDA ENORME')
    expect(session.editedFiles).toEqual(['D:\\repos\\aplicacao\\src\\guia.ts'])
    await expect(reader.readSession('../fora.jsonl')).rejects.toThrow(/sair/)
  })
})
