import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AssistantSandbox } from './assistant-sandbox'
import { createAssistantTools } from './assistant-tools'
import { ClaudeCodeReader } from './claude-code-reader'
import { findGitRepos, gitCommitsInSource } from './git-repos'
import { collectActivity } from './hours-activity'
import { HoursService } from './hours-service'

/** Cria um repositório com commits de dois autores. */
function makeRepo(
  dir: string,
  commits: Array<{ date: string; email: string; msg: string; name?: string }>,
): void {
  const run = (args: string[], env: Record<string, string> = {}) =>
    execFileSync('git', ['-C', dir, ...args], { env: { ...process.env, ...env } })
  execFileSync('git', ['init', '-q', dir])
  run(['config', 'user.email', 'eu@joao.dev'])
  run(['config', 'user.name', 'João'])
  commits.forEach((c, i) => {
    execFileSync('node', [
      '-e',
      `require('fs').writeFileSync(${JSON.stringify(path.join(dir, `f${i}.txt`))}, '${i}')`,
    ])
    run(['add', '.'])
    run(['-c', `user.email=${c.email}`, '-c', `user.name=${c.name ?? 'João'}`, 'commit', '-q', '-m', c.msg], {
      GIT_AUTHOR_DATE: `${c.date}T12:00:00`,
      GIT_COMMITTER_DATE: `${c.date}T12:00:00`,
    })
  })
}

describe('levantamento de atividade para as Horas', () => {
  let base: string
  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'devsuite-atividade-'))
  })
  afterEach(async () => {
    await rm(base, { recursive: true, force: true })
  })

  it('pasta de repositórios: acha os repositórios diretos e fica só com os commits do usuário', async () => {
    const repos = path.join(base, 'Empresa', 'Repositories')
    makeRepo(path.join(repos, 'api'), [
      { date: '2026-12-02', email: 'eu@joao.dev', msg: 'feat: glosa no demonstrativo' },
      { date: '2026-12-03', email: 'colega@empresa.com', name: 'Colega', msg: 'chore: commit de colega' },
    ])
    makeRepo(path.join(repos, 'portal'), [{ date: '2026-12-03', email: 'eu@joao.dev', msg: 'fix: login' }])
    await mkdir(path.join(repos, 'sem-git'))

    expect((await findGitRepos(repos)).map((r) => path.basename(r))).toEqual(['api', 'portal'])
    // A pasta da empresa (repositórios dois níveis abaixo) não vale como fonte.
    expect(await findGitRepos(path.join(base, 'Empresa'))).toEqual([])

    const mine = await gitCommitsInSource(repos, { since: '2026-12-01', until: '2026-12-14' })
    expect(mine.repos).toBe(2)
    expect(mine.commits.map((c) => `${c.date} [${c.repo}] ${c.message}`)).toEqual([
      '2026-12-02 [api] feat: glosa no demonstrativo',
      '2026-12-03 [portal] fix: login',
    ])
    // Commits com o e-mail noreply do GitHub: a identidade informada nos Ajustes pega.
    makeRepo(path.join(repos, 'web'), [
      {
        date: '2026-12-05',
        email: '45145741+joao5142@users.noreply.github.com',
        name: 'João Paulo',
        msg: 'feat: pdf',
      },
    ])
    const byConfig = await gitCommitsInSource(repos, { since: '2026-12-05', until: '2026-12-05' })
    expect(byConfig.commits).toEqual([])
    expect(byConfig.authors.map((a) => a.email)).toContain('45145741+joao5142@users.noreply.github.com')
    const byIdentity = await gitCommitsInSource(repos, {
      since: '2026-12-05',
      until: '2026-12-05',
      identities: ['joao5142'],
    })
    expect(byIdentity.commits.map((c) => c.message)).toEqual(['feat: pdf'])
    const all = await gitCommitsInSource(repos, {
      since: '2026-12-01',
      until: '2026-12-14',
      allAuthors: true,
    })
    expect(all.commits).toHaveLength(4) // os 3 iniciais + o do repositório "web"
  })

  it('horas_levantar_atividade junta commits e pedidos ao Claude Code por dia', async () => {
    const repos = path.join(base, 'Repositories')
    makeRepo(path.join(repos, 'api'), [
      { date: '2026-12-02', email: 'eu@joao.dev', msg: 'feat: glosa no demonstrativo' },
    ])
    const claudeDir = path.join(base, 'projects')
    await mkdir(path.join(claudeDir, 'a'), { recursive: true })
    await mkdir(path.join(claudeDir, 'b'), { recursive: true })
    const line = (o: unknown) => JSON.stringify(o)
    const local = (d: string) => new Date(`${d}T15:00:00`).toISOString()
    await writeFile(
      path.join(claudeDir, 'a', 's1.jsonl'),
      [
        line({
          type: 'user',
          timestamp: local('2026-12-02'),
          cwd: path.join(repos, 'api'),
          message: { content: 'Ajuste o cálculo da glosa' },
        }),
        line({
          type: 'user',
          timestamp: local('2026-12-04'),
          cwd: path.join(repos, 'api'),
          message: { content: 'Agora os testes' },
        }),
      ].join('\n'),
    )
    // Sessão de outro projeto: fica de fora.
    await writeFile(
      path.join(claudeDir, 'b', 's2.jsonl'),
      line({
        type: 'user',
        timestamp: local('2026-12-02'),
        cwd: path.join(base, 'pessoal'),
        message: { content: 'jogo' },
      }),
    )

    const library = path.join(base, 'biblioteca')
    await mkdir(library)
    const hours = new HoursService(() => library)
    const project = await hours.saveProject({
      name: 'Acme',
      billing: 'fixed',
      sources: ['Repositories'],
    })
    expect(project.sources).toEqual(['Repositories'])
    const readOnly = (root: string) =>
      new AssistantSandbox({
        getRoot: () => root,
        getDeny: () => [],
        trash: async () => undefined,
        readOnly: true,
      })
    const tools = createAssistantTools({
      sandbox: readOnly(library),
      hours,
      repos: [{ name: 'Repositories', path: repos, sandbox: readOnly(repos) }],
      claudeCode: new ClaudeCodeReader(claudeDir),
      onActivity: () => undefined,
    })
    const execute = tools.horas_levantar_atividade.execute as unknown as (
      input: unknown,
      options: unknown,
    ) => Promise<unknown>
    const result = (await execute(
      { projeto: 'acme', desde: '2026-12-01', ate: '2026-12-14' },
      { toolCallId: 't', messages: [] },
    )) as { dias: Array<{ data: string; repositorios: unknown[]; claude: string[] }>; avisos: string[] }

    expect(result.avisos).toEqual([])
    expect(result.dias).toEqual([
      {
        data: '2026-12-02',
        repositorios: [
          { repo: 'api', commits: [{ titulo: 'feat: glosa no demonstrativo', arquivos: ['f0.txt'] }] },
        ],
        claude: ['[api] Ajuste o cálculo da glosa'],
      },
      { data: '2026-12-04', repositorios: [], claude: ['[api] Agora os testes'] },
    ])
  })

  it('commit repetido conta uma vez e o corpo entra sem assinaturas', async () => {
    const repos = path.join(base, 'Repositories')
    makeRepo(path.join(repos, 'api'), [
      {
        date: '2026-12-02',
        email: 'eu@joao.dev',
        msg: 'fix: login\n\nCache separado para PF e PJ.\n\nCo-authored-by: X <x@x.dev>',
      },
      { date: '2026-12-02', email: 'eu@joao.dev', msg: 'fix: login' },
      { date: '2026-12-02', email: 'eu@joao.dev', msg: 'feat: relatório' },
    ])
    // Clone do mesmo repositório em outra pasta: os mesmos hashes.
    execFileSync('git', ['clone', '-q', path.join(repos, 'api'), path.join(repos, 'api2')])
    const hours = new HoursService(() => path.join(base, 'lib'))
    const project = await hours.saveProject({ name: 'Acme', billing: 'fixed', sources: ['Repositories'] })
    const r = await collectActivity({
      project,
      repos: [{ name: 'Repositories', path: repos }],
      claudeCode: null,
      gitIdentities: ['eu@joao.dev'],
      since: '2026-12-01',
      until: '2026-12-14',
    })
    expect(r.total.commits).toBe(2)
    const commits = r.dias.flatMap((d) => d.repositorios.flatMap((x) => x.commits))
    expect(commits.map((c) => c.titulo).sort()).toEqual(['feat: relatório', 'fix: login'])
    expect(JSON.stringify(r)).not.toContain('Co-authored')
  })
})
