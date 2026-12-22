import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  ASK_TOOL,
  CAPABILITY_GROUPS,
  OUT_OF_SCOPE_TOOL,
  capabilityState,
} from '../../shared/assistant-capabilities'
import type { AssistantActivity } from '../../shared/assistant'
import { AssistantSandbox } from './assistant-sandbox'
import { createAssistantTools } from './assistant-tools'
import { ClaudeCodeReader } from './claude-code-reader'
import { HoursService } from './hours-service'
import { KvStore } from './kv-store'
import { ProjectsService } from './projects-service'
import { ProposalsService } from './proposals-service'

describe('painel "O que ele faz"', () => {
  let base: string
  beforeEach(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'devsuite-capacidades-'))
  })
  afterEach(() => rm(base, { recursive: true, force: true }))

  const tools = (activity: AssistantActivity[] = []) => {
    const box = new AssistantSandbox({ getRoot: () => base, getDeny: () => [], trash: async () => undefined })
    return createAssistantTools({
      sandbox: box,
      hours: new HoursService(() => base),
      proposals: new ProposalsService(() => base),
      projects: new ProjectsService(new KvStore(() => path.join(base, 'app'))),
      repos: [{ name: 'api', path: base, sandbox: box }],
      claudeCode: new ClaudeCodeReader(base),
      onActivity: (a) => activity.push(a),
    })
  }

  it('a lista do painel e as ferramentas reais batem', () => {
    const real = Object.keys(tools())
      .filter((t) => t !== OUT_OF_SCOPE_TOOL && t !== ASK_TOOL)
      .sort()
    const listed = CAPABILITY_GROUPS.flatMap((g) => g.tools).sort()
    expect(listed).toEqual(real)
  })

  it('fora_do_alcance registra o pedido para a tela mostrar o botão', async () => {
    const activity: AssistantActivity[] = []
    const execute = tools(activity)[OUT_OF_SCOPE_TOOL].execute as unknown as (
      i: unknown,
      o: unknown,
    ) => Promise<unknown>
    await execute(
      { pedido: 'rodar npm test', motivo: 'não rodo comandos' },
      { toolCallId: 't', messages: [] },
    )
    expect(activity.at(-1)).toMatchObject({
      kind: 'scope',
      target: 'rodar npm test',
      detail: 'não rodo comandos',
      ok: true,
    })
  })

  it('grupos que dependem de ajuste dizem como ligar', () => {
    const ctx = { repos: 0, claudeCode: false, projects: 0 }
    const off = CAPABILITY_GROUPS.filter((g) => !capabilityState(g, ctx).on).map((g) => g.id)
    expect(off).toEqual(['projetos', 'repos', 'claude-code'])
    expect(
      CAPABILITY_GROUPS.every((g) => capabilityState(g, { repos: 1, claudeCode: true, projects: 1 }).on),
    ).toBe(true)
  })
})
