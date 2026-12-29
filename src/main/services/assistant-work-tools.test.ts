import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AssistantActivity } from '../../shared/assistant'
import { newProposal } from '../../shared/proposals'
import { AssistantSandbox } from './assistant-sandbox'
import { createAssistantTools } from './assistant-tools'
import { ProposalRegistry } from './assistant-proposals'
import { HoursService } from './hours-service'
import { KvStore } from './kv-store'
import { ProjectsService } from './projects-service'
import { ProposalsService } from './proposals-service'

const call = async (tools: ReturnType<typeof createAssistantTools>, name: string, input: unknown) =>
  (tools[name].execute as unknown as (i: unknown, o: unknown) => Promise<Record<string, unknown>>)(input, {
    toolCallId: 't',
    messages: [],
  })

describe('ferramentas de trabalho do assistente', () => {
  let base: string
  let library: string
  let hours: HoursService
  let proposals: ProposalsService
  let projects: ProjectsService
  let activity: AssistantActivity[]
  let tools: ReturnType<typeof createAssistantTools>
  let registry: ProposalRegistry

  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'devsuite-trabalho-'))
    library = path.join(base, 'biblioteca')
    await mkdir(library)
    hours = new HoursService(() => library)
    proposals = new ProposalsService(() => library)
    projects = new ProjectsService(new KvStore(() => path.join(base, 'app')))
    activity = []
    registry = new ProposalRegistry()
    tools = createAssistantTools({
      sandbox: new AssistantSandbox({
        getRoot: () => library,
        getDeny: () => [],
        trash: async () => undefined,
      }),
      hours,
      proposals,
      projects,
      today: '2026-12-15',
      gitIdentities: ['eu@joao.dev'],
      onActivity: (a) => activity.push(a),
      onProposal: (_view, apply) => registry.add('chat', apply!),
    })
  })
  afterEach(() => rm(base, { recursive: true, force: true }))

  it('dias sem lançamento juntam todos os projetos ativos', async () => {
    const a = await hours.saveProject({ name: 'Portal', billing: 'hourly', hourlyRate: 100 })
    const b = await hours.saveProject({ name: 'Api', billing: 'fixed' })
    await hours.addEntry(a.id, { date: '2026-12-01', title: 'x', minutes: 60 }, 'user')
    await hours.addEntry(b.id, { date: '2026-12-02', endDate: '2026-12-04', kind: 'vacation' }, 'user')
    const r = await call(tools, 'horas_dias_sem_lancamento', { mes: '2026-12' })
    expect(r.dias_sem_lancamento).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-14',
      '2026-12-15',
    ])
    expect(r.dias_com_lancamento).toBe(4)
  })

  it('lançar vários dias: os que já têm lançamento e os "sem atividade" ficam fora do cartão', async () => {
    const p = await hours.saveProject({ name: 'Acme', billing: 'fixed' })
    await hours.addEntry(p.id, { date: '2026-12-10', title: 'Login' }, 'user')
    const cards: Array<{ subtitle?: string; preview: unknown }> = []
    const own = createAssistantTools({
      sandbox: new AssistantSandbox({
        getRoot: () => library,
        getDeny: () => [],
        trash: async () => undefined,
      }),
      hours,
      today: '2026-12-15',
      onActivity: () => undefined,
      onProposal: (view, apply) => {
        cards.push(view)
        return registry.add('chat', apply!)
      },
    })
    const r = await call(own, 'horas_adicionar_dias', {
      projeto: 'Acme',
      lancamentos: [
        { data: '2026-12-10', titulo: 'Login de novo' },
        { data: '2026-12-11', titulo: 'Tela de perfil' },
        { data: '2026-12-12', titulo: 'Dia sem atividades registradas' },
        { data: '2026-12-14', titulo: 'Reuniões de alinhamento' },
      ],
    })
    expect(cards).toHaveLength(1)
    expect((cards[0].preview as { rows: Array<{ data: string }> }).rows.map((x) => x.data)).toEqual([
      'sex 11/12',
      'seg 14/12',
    ])
    expect(cards[0].subtitle).toBe('sex 11/12 a seg 14/12 · 2 dias')
    expect(r.fora_do_cartao).toEqual(['2026-12-10: já tem lançamento', '2026-12-12: sem atividade'])

    // Nada novo: em vez de um cartão repetido, o modelo recebe o motivo e o caminho.
    const none = await call(own, 'horas_adicionar_dias', {
      projeto: 'Acme',
      lancamentos: [{ data: '2026-12-10', titulo: 'Login outra vez' }],
    })
    expect(cards).toHaveLength(1)
    expect(String(none.erro)).toMatch(/já tem lançamento.*horas_editar/s)

    // Um dia só, pedido pelo usuário, continua podendo ter mais de um lançamento.
    await call(own, 'horas_adicionar', { projeto: 'Acme', data: '2026-12-10', titulo: 'Plantão à noite' })
    expect(cards).toHaveLength(2)
  })

  it('proposta aprovada contra as horas, resumo com alertas e rascunho novo', async () => {
    const project = await hours.saveProject({
      name: 'Portal do cooperado',
      billing: 'hourly',
      hourlyRate: 160,
    })
    await hours.addEntry(project.id, { date: '2026-11-10', title: 'a', minutes: 50 * 60 }, 'user')
    await hours.addEntry(project.id, { date: '2026-12-01', title: 'b', minutes: 35 * 60 }, 'user')
    const approved = {
      ...newProposal([]),
      title: 'Portal',
      client: 'Acme',
      status: 'approved' as const,
      hourlyRate: 160,
      hoursProjectId: project.id,
    }
    approved.steps = [{ ...approved.steps[0], hours: 100 }]
    const sent = {
      ...newProposal([approved]),
      title: 'App',
      status: 'sent' as const,
      issuedAt: '2026-11-20',
      validUntil: '2026-12-19',
    }
    await proposals.save({ version: 1, proposals: [approved, sent] })

    const real = await call(tools, 'propostas_horas_realizadas', {})
    expect(real.resultado).toEqual([
      expect.objectContaining({ estimatedHours: 100, loggedHours: 85, percent: 85, level: 'atencao' }),
    ])

    const resumo = (await call(tools, 'propostas_resumo', {})) as unknown as Array<{
      titulo: string
      alertas: string[]
    }>
    expect(resumo.find((p) => p.titulo === 'App')?.alertas).toEqual([
      'enviada há 25 dias, sem resposta registrada',
      'vence em 4 dias',
    ])

    const draft = await call(tools, 'propostas_criar_rascunho', {
      titulo: 'Integração TISS',
      cliente: 'Acme',
      cobranca: 'por_hora',
      valor_hora: 160,
      etapas: [
        { titulo: 'API', horas: 40 },
        { titulo: 'Telas', horas: 20 },
      ],
      fora_do_escopo: ['App mobile'],
    })
    expect(draft).toMatchObject({ cartao: 'Criar rascunho de proposta · Acme · por hora' })
    // Só cria depois do clique.
    expect((await proposals.load()).proposals).toHaveLength(2)
    const [id] = (registry as unknown as { items: Map<string, unknown> }).items.keys()
    expect(await registry.apply(id)).toMatchObject({
      summary: expect.stringMatching(/^Rascunho .* criado · 60 h$/),
    })
    const file = await proposals.load()
    expect(file.proposals).toHaveLength(3)
    expect(file.proposals[0]).toMatchObject({
      title: 'Integração TISS',
      status: 'draft',
      outOfScope: 'App mobile',
    })
    expect(activity.find((a) => a.kind === 'propose')?.ok).toBe(true)
  })

  it('standup e estado dos repositórios cadastrados', async () => {
    const repos = path.join(base, 'ClienteA', 'Repositories')
    const dir = path.join(repos, 'api')
    await mkdir(dir, { recursive: true })
    const git = (args: string[], date = '2026-12-14') =>
      execFileSync('git', ['-C', dir, ...args], {
        env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00`, GIT_COMMITTER_DATE: `${date}T12:00:00` },
      })
    execFileSync('git', ['init', '-q', '-b', 'main', dir])
    git(['config', 'user.email', 'eu@joao.dev'])
    git(['config', 'user.name', 'João'])
    await writeFile(path.join(dir, 'a.txt'), '1')
    git(['add', '.'])
    git(['commit', '-q', '-m', 'feat: glosa'], '2026-12-10')
    await writeFile(path.join(dir, 'b.txt'), '2')
    git(['add', '.'])
    git(['commit', '-q', '-m', 'fix: login'])
    await writeFile(path.join(dir, 'c.txt'), 'em andamento')
    await projects.addFolder('ClienteA', repos)

    const standup = await call(tools, 'projetos_standup', {})
    expect(standup.periodo).toBe('2026-12-14 a 2026-12-15')
    expect(standup.feito).toEqual([
      { cliente: 'ClienteA', repositorio: 'api', commits: [{ data: '2026-12-14', mensagem: 'fix: login' }] },
    ])
    expect(standup.em_andamento).toEqual([
      { cliente: 'ClienteA', repositorio: 'api', branch: 'main', alterados_sem_commit: 1 },
    ])

    const estado = (await call(tools, 'projetos_estado', {})) as unknown as Array<Record<string, unknown>>
    expect(estado[0]).toMatchObject({
      cliente: 'ClienteA',
      repositorio: 'api',
      alterados_sem_commit: 1,
      tem_remota: false,
    })
  })
})
