// Cliente SQL com SQLite: cadastro pelo arquivo, leitura, cadeado, prévia, coisas
// que nunca rodam (ATTACH, VACUUM INTO, extensão) e o agente com um modelo de mentira,
// inclusive uma consulta que nunca termina (a thread do SQLite é encerrada no tempo).
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  http = require('http')
const { DatabaseSync } = require('node:sqlite')
const OUT = out('sqlite')
let failed = 0
const ok = (name, cond, extra = '') => {
  if (!cond) failed++
  console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-sqlite-'))
const file = path.join(dataDir, 'loja.sqlite')
const db = new DatabaseSync(file)
db.exec(`
  CREATE TABLE clientes (id INTEGER PRIMARY KEY, nome TEXT NOT NULL, email TEXT, cpf TEXT);
  CREATE TABLE pedidos (id INTEGER PRIMARY KEY, cliente_id INTEGER REFERENCES clientes(id), status TEXT, total REAL);
  INSERT INTO clientes VALUES (1, 'Ana Souza', 'ana@exemplo.com', '529.982.247-25'), (2, 'Bruno Lima', 'bruno@exemplo.com', '111.444.777-35');
  INSERT INTO pedidos VALUES (1, 1, 'pago', 189.9), (2, 1, 'enviado', 74.5), (3, 2, 'pago', 312), (4, 2, 'pendente', 50);
`)
db.close()
const count = (sql) => {
  const d = new DatabaseSync(file)
  const n = Number(Object.values(d.prepare(sql).get())[0])
  d.close()
  return n
}

let port = 0
const requests = []
let script = []
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
const chunk = (delta, finish = null) => ({
  id: 'g',
  object: 'chat.completion.chunk',
  created: 1,
  model: 'm',
  choices: [{ index: 0, delta, finish_reason: finish }],
  ...(finish ? { usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } } : {}),
})
const server = http.createServer((req, res) => {
  let body = ''
  req.on('data', (d) => (body += d))
  req.on('end', () => {
    requests.push(JSON.parse(body))
    const step = script.shift() ?? 'fim'
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (typeof step === 'string')
      res.end(sse([chunk({ role: 'assistant', content: step }), chunk({}, 'stop')]))
    else
      res.end(
        sse([
          chunk({
            role: 'assistant',
            content: null,
            tool_calls: step.map(([name, args], index) => ({
              index,
              id: `c${requests.length}_${index}`,
              type: 'function',
              function: { name, arguments: JSON.stringify(args) },
            })),
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
  })
})

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: {
      ...testEnv(home),
      OPENROUTER_API_KEY: 'sk-or-teste-0000000000000000',
      OPENROUTER_BASE_URL: `http://127.0.0.1:${port}/api/v1`,
    },
  })
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] })
  }, file)
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1500, height: 920 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.locator('nav[aria-label="Navegação"] button').filter({ hasText: /^SQL/ }).first().click()
  await page.waitForTimeout(500)
  const S = 'div[data-tool="sql"] '

  // ---------- cadastro pelo arquivo
  await page.locator(S).getByRole('button', { name: 'Cadastrar a primeira conexão' }).click()
  const d = page.locator('dialog[open]')
  await d.getByRole('radio', { name: 'dev' }).click()
  // "Outros…": busca, escolhe um compatível e marca o cartão certo; Esc fecha só a lista
  await d.getByRole('button', { name: /Outros/ }).click()
  const menu = d.getByRole('menu', { name: 'Todos os bancos' })
  ok('Outros… abre a lista', await menu.isVisible())
  await page.keyboard.press('Escape')
  ok('Esc fecha só a lista', (await menu.count()) === 0 && (await page.locator('dialog[open]').count()) === 1)
  await d.getByRole('button', { name: /Outros/ }).click()
  await d.getByLabel('Buscar banco').fill('supa')
  ok('busca filtra', (await menu.getByRole('menuitem').count()) === 1)
  await menu.getByRole('menuitem', { name: /Supabase/ }).click()
  ok(
    'Supabase marca PostgreSQL e a porta 5432',
    (await d.getByRole('radio', { name: 'PostgreSQL', exact: true }).getAttribute('aria-checked')) ===
      'true' && (await d.getByLabel('Porta').inputValue()) === '5432',
  )
  await d.getByRole('button', { name: /Outros/ }).click()
  ok(
    'em breve não escolhe',
    (await menu.getByRole('menuitem', { name: /SQL Server/ }).getAttribute('aria-disabled')) === 'true',
  )
  await page.keyboard.press('Escape')
  await page.screenshot({ path: OUT + '/0-dialogo-servidor.png' })
  await d.getByRole('radio', { name: 'SQLite' }).click()
  ok(
    'SQLite esconde host, usuário, senha e SSL',
    (await d.getByLabel('Host').count()) === 0 && (await d.getByText('Conexão criptografada').count()) === 0,
  )
  await d.getByRole('button', { name: 'Escolher…' }).click()
  await page.waitForTimeout(300)
  ok(
    'arquivo escolhido e projeto preenchido',
    (await d.getByLabel('Arquivo do banco').inputValue()) === file &&
      (await d.getByLabel('Projeto (agrupa na lateral)').inputValue()) === 'loja',
  )
  await d.getByRole('button', { name: 'Testar' }).click()
  await page.waitForTimeout(1500)
  ok(
    'testar abre o arquivo e mostra a versão',
    /Abriu em \d+ ms · SQLite 3\./.test(await d.innerText()),
    await d
      .locator('[role=status]')
      .innerText()
      .catch(() => ''),
  )
  await page.screenshot({ path: OUT + '/1-dialogo.png' })
  await d.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(600)

  // um arquivo que não é banco é recusado
  const fake = path.join(dataDir, 'falso.db')
  fs.writeFileSync(fake, 'isto não é um banco')
  const refusedFake = await page.evaluate(async (f) => {
    try {
      await window.api.sql.save({
        project: 'x',
        env: 'local',
        engine: 'sqlite',
        host: '',
        port: 0,
        user: '',
        database: f,
        ssl: false,
        sslVerify: true,
        sslCa: '',
        previewWrites: true,
        agent: 'read',
        masks: [],
        lockByDefault: false,
        password: null,
      })
      return 'salvou'
    } catch (e) {
      return String(e)
    }
  }, fake)
  ok(
    'arquivo que não é SQLite é recusado',
    /não é um banco SQLite/.test(refusedFake),
    refusedFake.slice(0, 120),
  )

  // ---------- leitura
  const tree = page.locator(S + 'aside').first()
  await tree.getByRole('button', { name: /dev · loja\.sqlite/ }).click()
  await page.waitForTimeout(1600)
  ok(
    'árvore lista as tabelas',
    /clientes/.test(await tree.innerText()) && /pedidos/.test(await tree.innerText()),
  )
  await tree.getByRole('button', { name: 'Colunas de pedidos' }).click()
  await page.waitForTimeout(600)
  ok('colunas com PK e FK', /cliente_id/.test(await tree.innerText()), (await tree.innerText()).slice(0, 200))
  const editor = page.locator(S + '.cm-content')
  const res = page.locator(S + 'section[aria-label="Resultado"]')
  const typeSql = async (sql) => {
    await editor.click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type(sql)
  }
  const runKey = async (wait = 1200) => {
    await editor.click()
    await page.keyboard.press('Control+Enter')
    await page.waitForTimeout(wait)
  }
  await typeSql(
    'SELECT status, COUNT(*) AS n, SUM(total) AS soma FROM pedidos GROUP BY status ORDER BY n DESC',
  )
  await runKey(1500)
  ok('roda e mostra 3 linhas', /3 linhas/.test(await res.innerText()), (await res.innerText()).slice(0, 160))
  await page.screenshot({ path: OUT + '/2-leitura.png' })

  // ---------- exportar, salvar consulta e diagrama do banco
  const saida = path.join(dataDir, 'saida')
  await app.evaluate(({ dialog }, f) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: f })
  }, saida)
  await res.getByRole('button', { name: 'Exportar' }).click()
  await page.getByRole('menuitem', { name: /^Excel/ }).click()
  await page.waitForTimeout(900)
  ok(
    'exporta xlsx (zip) e põe a extensão',
    fs.existsSync(saida + '.xlsx') &&
      fs
        .readFileSync(saida + '.xlsx')
        .subarray(0, 2)
        .toString() === 'PK',
  )
  await res.getByRole('button', { name: 'Exportar' }).click()
  await page.getByRole('menuitem', { name: /^JSON/ }).click()
  await page.waitForTimeout(700)
  ok(
    'exporta JSON com as linhas',
    fs.existsSync(saida + '.json') && JSON.parse(fs.readFileSync(saida + '.json', 'utf8')).length === 3,
  )

  await page
    .locator(S)
    .getByRole('button', { name: /Salvar consulta na biblioteca/ })
    .click()
  await page.waitForTimeout(300)
  await page.locator('dialog[open] input').fill('pedidos por status')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(900)
  const lib = await page.evaluate(() => window.api.library.info())
  const savedFile = path.join(lib.areas.sql, 'loja', 'pedidos por status.sql')
  ok(
    'consulta salva em SQL/<projeto>/ e aparece na lateral',
    fs.existsSync(savedFile) &&
      /GROUP BY status/.test(fs.readFileSync(savedFile, 'utf8')) &&
      /pedidos por status/.test(await page.locator(S + 'ul[aria-label="Consultas salvas"]').innerText()),
  )
  ok(
    'aba ganha o nome da consulta',
    (await page.locator(S + '[role=tab]', { hasText: 'pedidos por status' }).count()) === 1,
  )

  await page
    .locator(S + 'header')
    .getByRole('button', { name: 'Mais ações' })
    .click()
  await page.getByRole('menuitem', { name: 'Diagrama do banco' }).click()
  await page.waitForTimeout(2500)
  const diag = page.locator('div[data-tool="diagrams"].h-full').first()
  ok(
    'diagrama do banco abre em Diagramas com as tabelas',
    (await diag.isVisible()) &&
      /clientes/.test(await diag.innerText()) &&
      /pedidos/.test(await diag.innerText()),
  )
  await page.screenshot({ path: OUT + '/2b-diagrama.png' })
  await page.locator('nav[aria-label="Navegação"] button').filter({ hasText: /^SQL/ }).first().click()
  await page.waitForTimeout(500)

  // ---------- cadeado, prévia e o que nunca roda
  const lockBtn = (name) => page.locator(S).getByRole('button', { name, exact: true })
  const isLocked = async () => (await lockBtn('Só leitura').getAttribute('aria-pressed')) === 'true'
  if (!(await isLocked())) await lockBtn('Só leitura').click()
  await typeSql("UPDATE pedidos SET status = 'cancelado' WHERE id = 4")
  await runKey(900)
  ok('trancada recusa UPDATE', /só leitura/.test(await res.innerText()))
  await lockBtn('Pode alterar').click()
  await runKey(1200)
  const banner = page.locator(S + '[aria-label="Alteração em prévia"]')
  ok(
    'prévia mostra 1 linha',
    /1 linha seria alterada/.test(await banner.innerText().catch(() => '')),
    await banner.innerText().catch(() => 'sem banner'),
  )
  await page.screenshot({ path: OUT + '/3-previa.png' })
  await banner.getByRole('button', { name: 'Desfazer' }).click()
  await page.waitForTimeout(800)
  ok('desfazer não grava nada', count("SELECT COUNT(*) FROM pedidos WHERE status = 'cancelado'") === 0)
  await runKey(1200)
  await banner.getByRole('button', { name: /Confirmar/ }).click()
  await page.waitForTimeout(800)
  ok('confirmar grava', count("SELECT COUNT(*) FROM pedidos WHERE status = 'cancelado'") === 1)

  for (const [sql, label] of [
    [`ATTACH DATABASE '${path.join(dataDir, 'outro.db')}' AS x`, 'ATTACH'],
    [`VACUUM INTO '${path.join(dataDir, 'copia.db')}'`, 'VACUUM INTO'],
    ["SELECT load_extension('/tmp/x.so')", 'load_extension'],
    ['BEGIN; DELETE FROM pedidos; COMMIT', 'BEGIN/COMMIT'],
  ]) {
    await typeSql(sql)
    await runKey(900)
    ok(
      `com o cadeado aberto, ${label} é recusado`,
      /Recusado|recus/i.test(await res.innerText()),
      (await res.innerText()).slice(0, 140),
    )
  }
  ok(
    'nenhum arquivo novo apareceu',
    !fs.existsSync(path.join(dataDir, 'outro.db')) && !fs.existsSync(path.join(dataDir, 'copia.db')),
  )
  ok('nada foi apagado', count('SELECT COUNT(*) FROM pedidos') === 4)
  // o processo principal também barra pelo IPC direto, com o cadeado "aberto"
  const ipc = await page.evaluate(async () => {
    const { connections } = await window.api.sql.list()
    try {
      await window.api.sql.run('x1', connections[0].id, null, "ATTACH '/tmp/aio-x.db' AS x", {
        locked: false,
        confirmed: true,
      })
      return 'rodou'
    } catch (e) {
      return String(e)
    }
  })
  ok(
    'IPC direto também recusa ATTACH',
    /Recusado/.test(ipc) && !fs.existsSync('/tmp/aio-x.db'),
    ipc.slice(0, 120),
  )
  await lockBtn('Só leitura').click()

  // ---------- agente
  const q =
    'SELECT c.nome, c.email, c.cpf, COUNT(p.id) AS pedidos FROM clientes c JOIN pedidos p ON p.cliente_id = c.id GROUP BY c.id'
  script = [
    [['sql_tabelas', {}]],
    [['sql_descrever_tabela', { tabela: 'clientes' }]],
    [['sql_consultar', { sql: q, motivo: 'pedidos por cliente' }]],
    [['sql_consultar', { sql: "DELETE FROM pedidos WHERE status = 'pago'", motivo: 'tentar apagar' }]],
    [
      [
        'sql_consultar',
        { sql: `ATTACH '${path.join(dataDir, 'agente.db')}' AS x`, motivo: 'tentar outro arquivo' },
      ],
    ],
    'Ana e Bruno têm **2** pedidos cada.',
  ]
  await typeSql(q)
  await page.locator(S).getByRole('button', { name: 'Explicar' }).click()
  await page.waitForTimeout(4000)
  const all = JSON.stringify(requests)
  ok('agente consultou o SQLite (resultado chegou ao modelo)', /Ana Souza/.test(all), all.slice(0, 80))
  ok(
    'e-mail e CPF não saem para o modelo',
    !/ana@exemplo\.com|529\.982\.247-25/.test(all.replace(/SELECT[^"]*/g, '')) && /•••/.test(all),
  )
  ok(
    'agente não apaga nem anexa arquivo',
    count('SELECT COUNT(*) FROM pedidos') === 4 && !fs.existsSync(path.join(dataDir, 'agente.db')),
  )
  ok(
    'o modelo recebeu as recusas',
    /não é uma leitura|só leitura|recus/i.test(all.slice(all.indexOf('tentar apagar'))),
  )
  ok(
    'dialeto SQLite no prompt',
    /SQLite: datas costumam ser texto/.test(JSON.stringify(requests[0]?.messages ?? '')),
  )
  await page.screenshot({ path: OUT + '/4-agente.png' })

  // ---------- fase 2: o agente propõe, você revisa e roda com prévia
  await page
    .locator(S + 'aside')
    .first()
    .getByRole('button', { name: 'Editar conexão' })
    .first()
    .click()
  await page.waitForTimeout(300)
  const dlg = page.locator('dialog[open]')
  await dlg.getByRole('radio', { name: 'Propor alterações' }).check()
  await dlg.getByRole('button', { name: 'Salvar conexão' }).click()
  await page.waitForTimeout(500)
  const cancelados = () => count("SELECT COUNT(*) FROM pedidos WHERE status = 'cancelado'")
  const antes = cancelados()
  script = [
    [
      [
        'sql_propor_alteracao',
        { sql: "UPDATE pedidos SET status = 'cancelado' WHERE id = 4", motivo: 'cancelar o pedido 4' },
      ],
    ],
    [
      [
        'sql_propor_alteracao',
        { sql: "UPDATE pedidos SET status = 'x'; DELETE FROM pedidos", motivo: 'dois comandos' },
      ],
    ],
    'Propus cancelar o pedido 4. Nada foi executado.',
  ]
  await page.getByLabel('Pergunta para o agente SQL').fill('cancele o pedido 4')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(3500)
  const card = page.locator(S + '[aria-label="Alteração proposta"]')
  ok('proposta aparece e nada mudou', (await card.count()) === 1 && cancelados() === antes)
  ok(
    'proposta com dois comandos é recusada para o modelo',
    /um comando por vez/.test(JSON.stringify(requests.slice(-2))),
  )
  await page.screenshot({ path: OUT + '/4b-proposta.png' })
  await card.getByRole('button', { name: 'Revisar e rodar com prévia' }).click()
  await page.waitForTimeout(1500)
  const prev = page.locator(S + '[aria-label="Alteração em prévia"]')
  ok(
    'rodar a proposta abre a prévia, sem gravar',
    /1 linha seria alterada/.test(await prev.innerText()) && cancelados() === antes,
  )
  await prev.getByRole('button', { name: 'Desfazer' }).click()
  await page.waitForTimeout(600)
  ok('desfazer a proposta não grava nada', cancelados() === antes)

  // consulta que nunca termina: a thread do SQLite é encerrada no tempo do agente (15 s)
  script = [
    [
      [
        'sql_consultar',
        {
          sql: 'WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r) SELECT COUNT(*) FROM r',
          motivo: 'sem fim',
        },
      ],
    ],
    'Parou no tempo.',
  ]
  const before = requests.length
  await page.locator(S).getByRole('button', { name: 'Explicar' }).click()
  await page.waitForTimeout(2000)
  const t0 = Date.now()
  const alive = await page.evaluate(async () => (await window.api.sql.list()).connections.length)
  ok(
    'app responde durante a consulta sem fim',
    alive === 1 && Date.now() - t0 < 1500,
    `${Date.now() - t0} ms`,
  )
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline && requests.length - before < 2) await page.waitForTimeout(500)
  const tookS = Math.round((Date.now() - t0) / 1000)
  await page.screenshot({ path: OUT + '/5-sem-fim.png' })
  const after = JSON.stringify(requests.slice(before))
  ok(
    `passou do tempo: cancelada e o modelo foi avisado (${tookS} s)`,
    /Passou de 15 s/.test(after) && tookS <= 20,
    (after.match(/Passou de[^"]*/) ?? ['sem aviso'])[0],
  )
  await typeSql('SELECT COUNT(*) FROM clientes')
  await runKey(1500)
  ok(
    'depois disso o SQLite volta a responder',
    /1 linha/.test(await res.innerText()),
    (await res.innerText()).slice(0, 80),
  )

  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  // fechar o app com uma consulta sem fim rodando: fecha logo, sem processo do SQLite sobrando
  await page.evaluate(() => {
    void window.api.sql
      .list()
      .then(({ connections }) =>
        window.api.sql
          .run(
            'sem-fim',
            connections[0].id,
            null,
            'WITH RECURSIVE r(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM r) SELECT COUNT(*) FROM r',
            { locked: true },
          )
          .catch(() => undefined),
      )
  })
  await page.waitForTimeout(1500)
  const closing = Date.now()
  await app.close()
  const closeMs = Date.now() - closing
  ok(`fecha o app com consulta sem fim rodando (${closeMs} ms)`, closeMs < 8000)
  server.closeAllConnections()
  server.close()
  fs.rmSync(dataDir, { recursive: true, force: true })
  if (failed) console.log(`FALHOU: ${failed}`)
  process.exit(failed ? 1 : 0)
})().catch((e) => {
  console.error('FALHOU', e)
  process.exit(1)
})
