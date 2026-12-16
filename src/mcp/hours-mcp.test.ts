import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { HoursService } from '../main/services/hours-service'
import { createHoursMcpServer } from './hours-mcp'

interface ToolReply {
  isError?: boolean
  content: Array<{ type: string; text: string }>
}

describe('servidor MCP das Horas', () => {
  let root: string
  let hours: HoursService
  let client: Client

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const reply = (await client.callTool({ name, arguments: args })) as ToolReply
    const text = reply.content[0].text
    return { error: reply.isError === true, text, data: reply.isError ? null : JSON.parse(text) }
  }

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'devsuite-mcp-'))
    hours = new HoursService(() => root)
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    await createHoursMcpServer(hours).connect(serverSide)
    client = new Client({ name: 'teste', version: '1.0.0' })
    await client.connect(clientSide)
  })
  afterEach(async () => {
    await client.close()
    await rm(root, { recursive: true, force: true })
  })

  it('oferece ver, adicionar e editar, mas não excluir', async () => {
    const { tools } = await client.listTools()
    expect(tools.map((t) => t.name).sort()).toEqual([
      'adicionar_lancamento',
      'editar_lancamento',
      'listar_lancamentos',
      'listar_projetos',
    ])
  })

  it('lança com descrição detalhada em projeto de valor fixo, sem horas', async () => {
    await hours.saveProject({ name: 'Acme Rio', billing: 'fixed' })
    const added = await call('adicionar_lancamento', {
      projeto: 'acme rio',
      data: '2026-11-30',
      titulo: 'Demonstrativo de parceiro',
      descricao: 'Mostrando cpf, hospital e classificação\n\nSeparando os impostos da guia',
      horas: 8,
    })
    expect(added.error).toBe(false)
    expect(added.data.lancamento).toMatchObject({ lancado_por: 'Claude', tipo: 'trabalho' })
    expect(added.data.lancamento).not.toHaveProperty('horas')

    const [saved] = await hours.getMonth((await hours.findProject('Acme Rio')).id, '2026-11')
    expect(saved).toMatchObject({ origin: 'claude', minutes: null })
    expect(saved.details).toContain('Separando os impostos')
    expect((await hours.mcpStatus()).client).toBe('teste')
  })

  it('guarda horas quando o projeto é por hora e lista o resumo', async () => {
    await hours.saveProject({ name: 'Site', billing: 'hourly', hourlyRate: 82 })
    await call('adicionar_lancamento', { projeto: 'Site', data: '2026-11-09', titulo: 'a', horas: 1.5 })
    await call('adicionar_lancamento', { projeto: 'Site', data: '2026-11-10', titulo: 'b', horas: '6:30' })
    const month = await call('listar_lancamentos', { projeto: 'Site', mes: '2026-11' })
    expect(month.data.resumo).toEqual({
      dias_trabalhados: 2,
      dias_de_ferias: 0,
      horas: '8:00',
      valor: 'R$ 656,00',
    })
    expect(month.data.lancamentos.map((l: { horas: string }) => l.horas)).toEqual(['1:30', '6:30'])

    const projects = await call('listar_projetos')
    expect(projects.data[0]).toMatchObject({
      nome: 'Site',
      guarda_horas: true,
      meses_com_lancamentos: ['2026-11'],
    })
  })

  it('edita só os campos enviados', async () => {
    const p = await hours.saveProject({ name: 'Site' })
    const mine = await hours.addEntry(p.id, { date: '2026-11-09', title: 'Compose local' }, 'user')
    const edited = await call('editar_lancamento', {
      projeto: p.id,
      id: mine.id,
      descricao: 'túnel ssh pro staging',
    })
    expect(edited.data.lancamento).toMatchObject({ titulo: 'Compose local', lancado_por: 'usuário' })
    expect((await hours.getMonth(p.id, '2026-11'))[0]).toMatchObject({ lastEditor: 'claude', origin: 'user' })
  })

  it('devolve erros que o modelo consegue corrigir', async () => {
    await hours.saveProject({ name: 'Site' })
    const noProject = await call('adicionar_lancamento', {
      projeto: 'Outro',
      data: '2026-11-09',
      titulo: 'x',
    })
    expect(noProject).toMatchObject({ error: true })
    expect(noProject.text).toContain('Projetos existentes: Site')
    const badDate = await call('adicionar_lancamento', { projeto: 'Site', data: '09/11/2026', titulo: 'x' })
    expect(badDate.text).toContain('AAAA-MM-DD')
    const noTitle = await call('adicionar_lancamento', { projeto: 'Site', data: '2026-11-09' })
    expect(noTitle.text).toContain('o que foi feito')
  })
})
