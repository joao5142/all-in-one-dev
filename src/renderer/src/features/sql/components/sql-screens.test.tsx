// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SqlConnection, SqlResult } from '@shared/sql'

// A ponte com o processo principal (window.api) não existe no teste: só o que as telas usam.
const api = vi.hoisted(() => ({
  sql: {
    onPendingEnded: vi.fn(),
    logLock: vi.fn(async () => undefined),
    exportResult: vi.fn(async () => '/tmp/resultado.xlsx'),
    tables: vi.fn(async () => []),
    columns: vi.fn(async () => []),
    run: vi.fn(),
  },
  library: {
    tree: vi.fn(async () => ({
      kind: 'folder',
      name: '',
      path: '',
      mtime: 0,
      size: 0,
      children: [
        {
          kind: 'folder',
          name: 'Loja',
          path: 'Loja',
          mtime: 0,
          size: 0,
          children: [{ kind: 'file', name: 'vendas.sql', path: 'Loja/vendas.sql', mtime: 0, size: 10 }],
        },
      ],
    })),
  },
  kv: { get: vi.fn(async () => null), set: vi.fn(async () => undefined) },
}))
vi.mock('@/lib/api', () => ({ api }))

const { useSql } = await import('../sql-store')
const { Toolbar } = await import('./Toolbar')
const { ResultPanel } = await import('./ResultPanel')
const { ConnectionsTree } = await import('./ConnectionsTree')
const { ConnectionPicker } = await import('./ConnectionPicker')

const conn = (over: Partial<SqlConnection> = {}): SqlConnection => ({
  id: 'c1',
  project: 'Loja',
  env: 'dev',
  engine: 'postgres',
  host: '127.0.0.1',
  port: 5432,
  user: 'app',
  database: 'loja',
  ssl: false,
  sslVerify: true,
  sslCa: '',
  previewWrites: true,
  agent: 'read',
  masks: [],
  lockByDefault: false,
  hasPassword: true,
  ...over,
})

const result: SqlResult = {
  columns: [
    { name: 'uf', type: 'text' },
    { name: 'pedidos', type: 'int8' },
    { name: 'cliente_id', type: 'int4' },
  ],
  rows: [
    ['SP', 1413, 7],
    ['MG', 1414, 9],
  ],
  rowCount: 2,
  truncated: false,
  affected: null,
  ms: 6,
  messages: ['SELECT 2'],
}

const baseRun = {
  running: false,
  runId: null,
  result,
  wrote: false,
  error: null,
  sql: 'SELECT 1',
  pending: null,
  notice: null,
  plan: null,
}

beforeEach(() => {
  const c = conn()
  useSql.setState({
    connections: [c, conn({ id: 'c2', env: 'prod', database: 'loja_prod', lockByDefault: true })],
    loaded: true,
    tabs: [{ id: 't1', connId: 'c1', database: 'loja', title: 'loja', sql: 'SELECT 1', locked: true }],
    activeTab: 't1',
    tables: {
      'c1|loja': [
        { name: 'pedidos', kind: 'table', rows: 12000 },
        { name: 'clientes', kind: 'table', rows: 1500 },
        { name: 'vw_vip', kind: 'view', rows: null },
      ],
    },
    columns: {},
  })
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('barra de ferramentas', () => {
  it('cadeado em dois botões: o pressionado mostra o estado e o outro troca', () => {
    const tab = useSql.getState().tabs[0]
    render(
      <Toolbar
        tab={tab}
        conn={conn()}
        running={false}
        pending={false}
        onRun={() => {}}
        onExplain={() => {}}
        onFormat={() => {}}
        onSave={() => {}}
        agentAllowed
      />,
    )
    expect(screen.getByRole('button', { name: /Só leitura/ }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: /Pode alterar/ }))
    expect(useSql.getState().tabs[0].locked).toBe(false)
    expect(api.sql.logLock).toHaveBeenCalledWith('c1', 'loja', 'cadeado aberto')
  })

  it('com alteração em prévia, Executar fica bloqueado', () => {
    render(
      <Toolbar
        tab={useSql.getState().tabs[0]}
        conn={conn()}
        running={false}
        pending
        onRun={() => {}}
        onExplain={() => {}}
        onFormat={() => {}}
        onSave={() => {}}
        agentAllowed={false}
      />,
    )
    expect((screen.getByRole('button', { name: /Executar/ }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: /Explicar/ }) as HTMLButtonElement).disabled).toBe(true)
  })
})

describe('resultado', () => {
  it('números formatados, barras só em colunas que não são id, e exportar chama o processo principal', async () => {
    const { container } = render(
      <ResultPanel tabId="t1" run={baseRun} conn={conn()} title="loja" onPlan={() => {}} />,
    )
    expect(screen.getByText('2 linhas')).toBeTruthy()
    expect(screen.getByText('1.413')).toBeTruthy()
    // Barras: uma por linha na coluna "pedidos"; nenhuma em "cliente_id".
    expect(container.querySelectorAll('tbody [aria-hidden="true"]').length).toBe(2)
    fireEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: /^Excel/ }))
    })
    expect(api.sql.exportResult).toHaveBeenCalledWith(
      'xlsx',
      { columns: result.columns, rows: result.rows },
      'loja',
    )
  })

  it('erro vai para a aba Mensagens e Plano pede o plano uma vez', () => {
    const onPlan = vi.fn()
    render(
      <ResultPanel
        tabId="t1"
        run={{ ...baseRun, result: null, error: 'relation "x" does not exist' }}
        conn={conn()}
        title="loja"
        onPlan={onPlan}
      />,
    )
    expect(screen.getByRole('tab', { name: /Mensagens \(1\)/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: 'Plano' }))
    expect(onPlan).toHaveBeenCalledTimes(1)
  })
})

describe('lateral', () => {
  it('cartão do banco, tabelas e visões separadas, consultas salvas do projeto e as outras conexões', async () => {
    await act(async () => {
      render(<ConnectionsTree activeConn="c1" activeDb="loja" onEdit={() => {}} onTable={() => {}} />)
    })
    const tables = screen.getByRole('list', { name: 'Tabelas de loja' })
    expect(
      within(tables)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([expect.stringContaining('pedidos12.000'), expect.stringContaining('clientes1.500')])
    expect(screen.getByRole('list', { name: 'Visões de loja' }).textContent).toContain('vw_vip')
    expect(screen.getByRole('list', { name: 'Consultas salvas' }).textContent).toContain('vendas')
    expect(screen.getByRole('list', { name: 'Conexões' }).textContent).toContain('produção')
    fireEvent.change(screen.getByLabelText('Filtrar tabelas'), { target: { value: 'cli' } })
    expect(
      within(screen.getByRole('list', { name: 'Tabelas de loja' })).getAllByRole('listitem'),
    ).toHaveLength(1)
  })
})

describe('troca de conexão no cabeçalho', () => {
  it('mostra ambiente e motor; escolher outra abre a aba dela', () => {
    render(<ConnectionPicker conn={conn()} database="loja" onEdit={() => {}} onNew={() => {}} />)
    const pill = screen.getByRole('button', { name: 'Trocar de conexão' })
    expect(pill.textContent).toContain('dev')
    expect(pill.textContent).toContain('PostgreSQL')
    fireEvent.click(pill)
    fireEvent.click(within(screen.getByRole('menu')).getByRole('menuitem', { name: /produção/ }))
    const { tabs, activeTab } = useSql.getState()
    expect(tabs.find((t) => t.id === activeTab)?.connId).toBe('c2')
    // Produção trancada por padrão: a aba nova abre só leitura.
    expect(tabs.find((t) => t.id === activeTab)?.locked).toBe(true)
  })
})
