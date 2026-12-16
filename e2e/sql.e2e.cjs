const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('sql')
let failed = 0
const ok = (name, cond, extra = '') => {
  if (!cond) failed++
  console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))

// Precisa de dois bancos de teste, com os dados de e2e/fixtures (ver e2e/README.md):
//   AIO_E2E_MYSQL=mysql://usuario:senha@127.0.0.1:3306/assinatura_digital
//   AIO_E2E_PG=postgres://usuario:senha@127.0.0.1:5432/micro
const MY = process.env.AIO_E2E_MYSQL
const PG = process.env.AIO_E2E_PG
if (!MY || !PG) {
  console.log('PULADO: defina AIO_E2E_MYSQL e AIO_E2E_PG (bancos com os dados de e2e/fixtures)')
  process.exit(0)
}
const myu = new URL(MY)
const pgu = new URL(PG)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const PASSWORDS = new RegExp(
  [decodeURIComponent(myu.password), decodeURIComponent(pgu.password)].filter(Boolean).map(esc).join('|') ||
    '^$',
)
let port = 0
const launch = () =>
  _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: {
      ...testEnv(home),
      OPENROUTER_API_KEY: 'sk-or-teste-0000000000000000',
      OPENROUTER_BASE_URL: `http://127.0.0.1:${port}/api/v1`,
    },
  })
const S = 'div[data-tool="sql"] '

// "Modelo" de mentira que fala o protocolo do OpenRouter: o agente roda de verdade contra o banco.
const http = require('http')
const requests = []
let script = []
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
const chunk = (delta, finish = null, usage) => ({
  id: 'g',
  object: 'chat.completion.chunk',
  created: 1,
  model: 'm',
  choices: [{ index: 0, delta, finish_reason: finish }],
  ...(usage ? { usage } : {}),
})
const server = http.createServer((req, res) => {
  let body = ''
  req.on('data', (d) => (body += d))
  req.on('end', () => {
    requests.push(JSON.parse(body))
    const step = script.shift() ?? 'fim'
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (typeof step === 'string')
      res.end(
        sse([
          chunk({ role: 'assistant', content: step }),
          chunk({}, 'stop', { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }),
        ]),
      )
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

async function fillConnection(page, { project, env, engine, url, host, port, user, password, database }) {
  const d = page.locator('dialog[open]')
  await d.getByLabel('Projeto (agrupa na lateral)').fill(project)
  await d.getByRole('radio', { name: env }).click()
  if (engine) await d.getByRole('radio', { name: engine, exact: true }).click()
  if (url) await d.getByLabel('Colar string de conexão').fill(url)
  if (host) await d.getByLabel('Host').fill(host)
  if (port) await d.getByLabel('Porta').fill(String(port))
  if (user) await d.getByLabel('Usuário').fill(user)
  if (password) await d.getByLabel(/^Senha/).fill(password)
  if (database) await d.getByLabel(/^Banco/).fill(database)
}

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  port = server.address().port
  let app = await launch()
  let page = await app.firstWindow()
  await page.setViewportSize({ width: 1500, height: 920 })
  const errors = []
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  }
  watch(page)
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.locator('nav[aria-label="Navegação"] button').filter({ hasText: /^SQL/ }).first().click()
  await page.waitForTimeout(600)
  ok('tela vazia convida a cadastrar', /Nenhuma conexão ainda/.test(await page.locator(S).innerText()))
  await page.screenshot({ path: OUT + '/0-vazio.png' })

  // MySQL dev pela string de conexão
  await page.locator(S).getByRole('button', { name: 'Cadastrar a primeira conexão' }).click()
  await fillConnection(page, { project: 'Assinatura Digital', env: 'dev', url: MY })
  const d = page.locator('dialog[open]')
  ok(
    'string preenche os campos',
    (await d.getByLabel('Host').inputValue()) === myu.hostname &&
      (await d.getByLabel('Porta').inputValue()) === (myu.port || '3306') &&
      (await d.getByLabel(/^Banco/).inputValue()) === 'assinatura_digital',
  )
  await d.getByRole('button', { name: 'Testar' }).click()
  await page.waitForTimeout(1500)
  ok(
    'testar conecta',
    /Conectou em \d+ ms/.test(await d.innerText()),
    await d
      .locator('[role=status]')
      .innerText()
      .catch(() => ''),
  )
  await page.screenshot({ path: OUT + '/1-dialogo.png' })
  await d.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(600)

  // PostgreSQL produção à mão, com senha errada primeiro
  await page.locator('header').getByRole('button', { name: 'Nova conexão' }).click()
  await fillConnection(page, {
    project: 'Micro',
    env: 'produção',
    engine: 'PostgreSQL',
    host: pgu.hostname,
    port: pgu.port || 5432,
    user: decodeURIComponent(pgu.username),
    password: 'errada',
    database: 'micro',
  })
  await d.getByRole('button', { name: 'Testar' }).click()
  await page.waitForTimeout(1500)
  const wrong = await d.locator('[role=status]').innerText()
  ok(
    'senha errada: mensagem clara sem a senha',
    /senha|autentica/i.test(wrong) && !/errada/.test(wrong),
    wrong,
  )
  ok(
    'produção nasce com agente só no schema',
    await d.getByRole('radio', { name: 'Só o schema' }).isChecked(),
  )
  ok('produção nasce trancada', await d.getByLabel(/Abas novas só leitura/).isChecked())
  await d.getByLabel(/^Senha/).fill(decodeURIComponent(pgu.password))
  await d.getByRole('radio', { name: 'Ler dados' }).click()
  await page.screenshot({ path: OUT + '/2-dialogo-prod.png' })
  await d.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(600)

  const tree = page.locator(S + 'aside').first()
  const lockBtn = (name) => page.locator(S).getByRole('button', { name, exact: true })
  const isLocked = async () => (await lockBtn('Só leitura').getAttribute('aria-pressed')) === 'true'
  const treeText = await tree.innerText()
  ok(
    'lateral agrupa por projeto',
    /ASSINATURA DIGITAL|Assinatura Digital/i.test(treeText) && /MICRO|Micro/i.test(treeText),
  )
  ok(
    'sem cofre no Linux de teste: aviso aparece',
    /Sem cofre do sistema/.test(await page.locator(S).innerText()),
  )
  const cfg = path.join(home, 'AppData', 'Dev Suite', 'data')
  const files = fs.readdirSync(cfg).filter((f) => f.startsWith('sql'))
  const raw = files.map((f) => fs.readFileSync(path.join(cfg, f), 'utf8')).join('\n')
  ok(
    'senhas não vão para o disco',
    files.includes('sql-connections.json') && !PASSWORDS.test(raw),
    files.join(','),
  )

  // aba do MySQL, árvore e duplo clique
  await tree.getByRole('button', { name: /dev · assinatura_digital/ }).click()
  await page.waitForTimeout(1600)
  ok('árvore lista as tabelas', /envelope_signers/.test(await tree.innerText()))
  await tree.getByRole('button', { name: 'Colunas de envelope_signers' }).click()
  await page.waitForTimeout(800)
  ok('colunas com tipo', /cpf/.test(await tree.innerText()))
  // clicar no nome da tabela também abre e fecha as colunas
  const nameBtn = tree.getByRole('button', { name: 'envelope_signers', exact: true })
  await nameBtn.click()
  await page.waitForTimeout(300)
  ok('clique no nome fecha as colunas', !/cpf/.test(await tree.innerText()))
  await nameBtn.click()
  await page.waitForTimeout(500)
  ok(
    'clique no nome abre de novo',
    /cpf/.test(await tree.innerText()) && (await nameBtn.getAttribute('aria-expanded')) === 'true',
  )
  const agentPane = page.locator(S + 'section[aria-label="Agente SQL"]')
  ok(
    'sugestões do agente servem para qualquer banco',
    (await agentPane.getByRole('button', { name: /tabelas principais/ }).count()) === 1 &&
      !/envelope|signat/i.test(await agentPane.innerText()),
  )
  await tree.getByRole('button', { name: 'envelopes', exact: true }).dblclick()
  await page.waitForTimeout(300)
  const editor = page.locator(S + '.cm-content')
  ok('duplo clique escreve o SELECT', /FROM envelopes/.test(await editor.innerText()))
  await editor.click()
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(1500)
  const res = page.locator(S + 'section[aria-label="Resultado"]')
  ok(
    'roda e mostra 28 linhas',
    /28 linhas/.test(await res.innerText()),
    (await res.innerText()).slice(0, 120),
  )
  ok(
    'tipos com nome',
    /idchar|id\s*char/.test((await res.locator('thead').innerText()).replace(/\s+/g, '')),
    (await res.locator('thead').innerText()).replace(/\s+/g, ' '),
  )
  await page.screenshot({ path: OUT + '/3-mysql.png' })

  // Explicar: o agente de verdade, com o modelo de mentira, contra o MySQL
  const q = 'SELECT status, COUNT(*) AS total FROM envelopes GROUP BY status'
  script = [
    [['sql_tabelas', {}]],
    [
      [
        'sql_consultar',
        {
          sql:
            'SELECT nome, email, cpf, CONCAT(nome, ' +
            "' <'" +
            ', email, ' +
            "'>'" +
            ') AS contato FROM envelope_signers ORDER BY id LIMIT 3',
          motivo: 'amostra de signatários',
        },
      ],
    ],
    [['sql_consultar', { sql: q, motivo: 'contar por status' }]],
    'Há **14** pendentes. Para ver de novo:\n\n```sql\n' + q + ' ORDER BY total DESC;\n```',
  ]
  await page.locator(S).getByRole('button', { name: 'Explicar' }).click()
  await page.waitForTimeout(2500)
  const all = JSON.stringify(requests)
  ok(
    'Explicar manda o SQL do editor no prompt',
    /FROM envelopes/.test(JSON.stringify(requests[0]?.messages ?? '')),
  )
  ok(
    'toda chamada pede ZDR e usa o Sonnet',
    requests.length === 4 &&
      requests.every(
        (r) =>
          r.provider?.zdr === true &&
          r.provider?.data_collection === 'deny' &&
          r.model === 'anthropic/claude-sonnet-5.5',
      ),
    JSON.stringify(requests.map((r) => [r.model, r.provider])),
  )
  ok(
    'nada sensível sai: senha, host, e-mail, CPF',
    !PASSWORDS.test(all) &&
      !/p00@exemplo|120\.511\.662-47/.test(all) &&
      !all.includes(':' + (myu.port || '3306')) &&
      /•••/.test(all),
  )
  const agentText = await page.locator(S).innerText()
  ok('agente mostra passos e resposta', /3 passos · 2 consultas/.test(agentText) && /14/.test(agentText))
  await page.screenshot({ path: OUT + '/4-agente.png' })
  const tabsBefore = await page.locator(S + '[role=tab]').count()
  await page.locator(S).getByRole('button', { name: 'Abrir SQL no editor' }).click()
  await page.waitForTimeout(400)
  ok(
    '"Abrir SQL no editor" abre nova aba com o SQL',
    (await page.locator(S + '[role=tab]').count()) === tabsBefore + 1 &&
      /ORDER BY total DESC/.test(await editor.innerText()),
  )

  // produção: só leitura
  await tree.getByRole('button', { name: /produção · micro/ }).click()
  await page.waitForTimeout(400)
  ok('aba de produção abre trancada', await isLocked())
  await editor.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('SELECT status, count(*) FROM envelopes GROUP BY 1 ORDER BY 2 DESC')
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(1500)
  ok(
    'leitura em produção roda (5 linhas)',
    /5 linhas/.test(await res.innerText()),
    (await res.innerText()).slice(0, 160),
  )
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
  const pd = page.locator('dialog[open]')
  const banner = page.locator(S + '[aria-label="Alteração em prévia"]')
  const typedOk = async () => {
    await pd.locator('input').fill('produção')
    await pd.getByRole('button', { name: 'Rodar em produção' }).click()
    await page.waitForTimeout(1500)
  }
  const count = async (where) => {
    await page.locator(S).getByRole('button', { name: 'Pode alterar' }).count()
    await editor.innerText()
    await typeSql(`SELECT count(*) AS n FROM envelopes WHERE ${where}`)
    await runKey()
    const v = (await res.locator('tbody td').nth(1).innerText()).trim()
    return Number(v)
  }

  await typeSql("UPDATE envelopes SET status = 'aio_teste' WHERE status = 'draft'")
  await runKey(1000)
  ok('trancada recusa UPDATE', /só leitura/.test(await res.innerText()))
  await lockBtn('Pode alterar').click()
  await runKey(800)
  ok(
    'produção pede para digitar',
    /PRODUÇÃO/.test(await pd.innerText()) && /quantas linhas mudariam/.test(await pd.innerText()),
  )
  await page.screenshot({ path: OUT + '/5-confirma.png' })
  await pd.locator('input').fill('sim')
  await pd.getByRole('button', { name: 'Rodar em produção' }).click()
  await page.waitForTimeout(300)
  ok('texto errado não confirma', (await page.locator('dialog[open]').count()) === 1)
  await typedOk()
  ok(
    'prévia mostra quantas linhas e o tempo',
    /1 linha seria alterada · nada foi gravado ainda/.test(await banner.innerText().catch(() => '')) &&
      /Desfaz sozinha em 0:5\d|Desfaz sozinha em 1:00/.test(await banner.innerText()),
    await banner.innerText().catch(() => 'sem banner'),
  )
  ok(
    'Executar fica bloqueado durante a prévia',
    await page.locator(S).getByRole('button', { name: 'Executar' }).isDisabled(),
  )
  await page.screenshot({ path: OUT + '/6-previa.png' })
  await banner.getByRole('button', { name: 'Desfazer' }).click()
  await page.waitForTimeout(800)
  ok(
    'desfazer avisa e some',
    /Desfeito: nada foi gravado/.test(await res.innerText()) && (await banner.count()) === 0,
  )
  ok('desfeito de verdade', (await count("status = 'aio_teste'")) === 0)

  await typeSql("UPDATE envelopes SET status = 'aio_teste' WHERE status = 'draft'")
  await runKey(800)
  await typedOk()
  await banner.getByRole('button', { name: /Confirmar 1 linha/ }).click()
  await page.waitForTimeout(900)
  ok('confirmar grava e avisa', /Confirmado: 1 linha alterada/.test(await res.innerText()))
  ok('produção tranca de novo depois de confirmar', await isLocked())
  ok('gravado de verdade', (await count("status = 'aio_teste'")) === 1)
  await lockBtn('Pode alterar').click()
  await typeSql("UPDATE envelopes SET status = 'draft' WHERE status = 'aio_teste'")
  await runKey(800)
  await typedOk()
  await banner.getByRole('button', { name: /Confirmar/ }).click()
  await page.waitForTimeout(800)
  await lockBtn('Pode alterar').click()
  await typeSql('UPDATE envelopes SET updated_at = updated_at')
  await runKey(800)
  await typedOk()
  ok(
    'sem WHERE ganha aviso',
    /Sem WHERE: altera a tabela inteira/.test(await banner.innerText().catch(() => '')) &&
      /28 linhas seriam/.test(await banner.innerText().catch(() => '')),
  )
  await page.screenshot({ path: OUT + '/6b-sem-where.png' })
  await banner.getByRole('button', { name: 'Desfazer' }).click()
  await page.waitForTimeout(600)

  // cancelar para também no servidor
  await typeSql('SELECT pg_sleep(30)')
  await editor.click()
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(700)
  const t0 = Date.now()
  await page.locator(S).getByRole('button', { name: 'Cancelar' }).click()
  await page.waitForTimeout(1200)
  ok('cancelar responde rápido', /Consulta cancelada/.test(await res.innerText()) && Date.now() - t0 < 4000)
  ok(
    'servidor parou o pg_sleep',
    (await count(
      "id IS NOT NULL AND (SELECT count(*) FROM pg_stat_activity WHERE query LIKE 'SELECT pg_sleep(30)%' AND state = 'active') > 0",
    )) === 0,
  )

  // MySQL: estrutura não dá para desfazer
  await tree.getByRole('button', { name: /dev · assinatura_digital/ }).click()
  await page.waitForTimeout(400)
  await typeSql('CREATE TABLE aio_tmp (id int)')
  await runKey(800)
  ok(
    'estrutura no MySQL avisa que não dá para desfazer',
    /Não dá para desfazer/.test(await pd.innerText().catch(() => '')),
  )
  await pd.getByRole('button', { name: 'Rodar' }).click()
  await page.waitForTimeout(1200)
  await typeSql('DROP TABLE aio_tmp')
  await runKey(800)
  await pd.getByRole('button', { name: 'Rodar' }).click()
  await page.waitForTimeout(1200)
  ok(
    'estrutura rodou direto',
    !/Erro|erro/.test(
      await res
        .locator('[role=alert]')
        .innerText()
        .catch(() => ''),
    ),
  )
  // dev também tem prévia por padrão
  await typeSql("UPDATE envelopes SET updated_at = updated_at WHERE status = 'draft'")
  await runKey(1200)
  ok(
    'dev: prévia sem perguntar antes',
    /1 linha seria alterada/.test(await banner.innerText().catch(() => '')) && (await pd.count()) === 0,
  )
  await banner.getByRole('button', { name: /Confirmar/ }).click()
  await page.waitForTimeout(600)

  // histórico
  await page.locator('header').getByRole('button', { name: 'Histórico' }).click()
  await page.waitForTimeout(800)
  const hd = page.locator('dialog[open]')
  await hd.getByLabel('Só a conexão aberta').uncheck()
  await page.waitForTimeout(600)
  const ht = await hd.innerText()
  ok(
    'histórico tem leituras, alterações, estrutura, cadeado e conexão',
    /leitura/.test(ht) &&
      /alteração/.test(ht) &&
      /estrutura/.test(ht) &&
      /cadeado aberto/.test(ht) &&
      /conexão criada/.test(ht),
    ht.slice(0, 300),
  )
  ok(
    'histórico tem desfeita, confirmada, recusada e cancelada',
    /desfeita/.test(ht) && /confirmada/.test(ht) && /recusada/.test(ht) && /cancelada/.test(ht),
  )
  ok('histórico tem a pergunta e os passos do agente', /pergunta/.test(ht) && /Agente/.test(ht))
  await page.screenshot({ path: OUT + '/9-historico.png' })
  await hd.getByRole('radio', { name: 'Agente' }).click()
  await page.waitForTimeout(500)
  const rowsAgent = await hd.locator('table tbody tr[aria-selected]').allInnerTexts()
  ok(
    'filtro Agente',
    rowsAgent.length > 0 && rowsAgent.every((r) => /Agente/.test(r)),
    String(rowsAgent.length),
  )
  await hd.getByRole('radio', { name: 'Só alterações' }).click()
  await page.waitForTimeout(500)
  const rowsW = await hd.locator('table tbody tr[aria-selected]').allInnerTexts()
  ok('filtro Só alterações', rowsW.length > 0 && rowsW.every((r) => /alteração|estrutura/.test(r)))
  await hd.locator('table tbody tr[aria-selected]').first().click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/9b-historico-detalhe.png' })
  const tabsN = await page.locator(S + '[role=tab]').count()
  await hd.getByRole('button', { name: 'Abrir no editor' }).click()
  await page.waitForTimeout(500)
  ok('"Abrir no editor" do histórico abre aba', (await page.locator(S + '[role=tab]').count()) === tabsN + 1)

  // SSL: aviso para produção fora desta máquina
  await page.locator('header').getByRole('button', { name: 'Nova conexão' }).click()
  await fillConnection(page, { project: 'X', env: 'produção', host: 'db.empresa.com.br' })
  ok(
    'fora deste computador: SSL e certificado obrigatórios',
    /Obrigatória e com certificado conferido/.test(await pd.innerText()) &&
      (await pd.getByLabel('Conexão criptografada (SSL)').isChecked()) &&
      (await pd.getByLabel('Conexão criptografada (SSL)').isDisabled()) &&
      (await pd.getByLabel('Conferir o certificado').isChecked()) &&
      (await pd.getByLabel('Conferir o certificado').isDisabled()),
  )
  ok(
    'campo do certificado da empresa aparece',
    (await pd.getByLabel('Certificado da empresa (CA)').count()) === 1,
  )
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  // deixa uma aba de produção destravada para ver se volta trancada ao reabrir
  await tree.getByRole('button', { name: /produção · micro/ }).click()
  await page.waitForTimeout(300)
  if (await isLocked()) await lockBtn('Pode alterar').click()

  // erro de SQL
  await editor.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('SELECT * FROM nao_existe')
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(1000)
  ok('erro do banco aparece', /nao_existe/.test(await res.innerText()))

  // tema papel
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'papel'
  })
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/7-papel.png' })
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'grafite'
  })

  // reabrir: abas e conexões voltam; senha (sem cofre) não
  await page.waitForTimeout(800)
  // prévia aberta ao fechar o app: precisa ser desfeita
  await typeSql("UPDATE envelopes SET status = 'aio_fechou' WHERE status = 'draft'")
  await runKey(800)
  await typedOk()
  ok('prévia aberta antes de fechar', (await banner.count()) === 1)
  const nTabs = await page.locator(S + '[role=tab]').count()
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  watch(page)
  await page.setViewportSize({ width: 1500, height: 920 })
  await page.waitForTimeout(1200)
  await page.locator('nav[aria-label="Navegação"] button').filter({ hasText: /^SQL/ }).first().click()
  await page.waitForTimeout(1200)
  ok('abas voltam depois de reabrir', (await page.locator(S + '[role=tab]').count()) === nTabs)
  await page
    .locator(S + '[aria-label="Abas de consulta"] [role=tab]', { hasText: /^micro/ })
    .first()
    .click()
  await page.waitForTimeout(400)
  ok('aba de produção volta trancada ao reabrir', await isLocked())
  const { Client } = require('pg')
  const pgc = new Client({ connectionString: PG })
  await pgc.connect()
  const left = (await pgc.query("SELECT count(*)::int AS n FROM envelopes WHERE status = 'aio_fechou'"))
    .rows[0].n
  await pgc.end()
  ok('fechar o app desfez a prévia', left === 0, String(left))
  await page.locator('header').getByRole('button', { name: 'Histórico' }).click()
  await page.waitForTimeout(800)
  const first = await page.locator('dialog[open] table tbody tr[aria-selected]').first().innerText()
  ok(
    'histórico marca a prévia como desfeita',
    /aio_fechou/.test(first) && /desfeita/.test(first),
    first.replace(/\s+/g, ' '),
  )
  await page.keyboard.press('Escape')
  await page.waitForTimeout(200)
  await page.locator(S + '.cm-content').click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('SELECT 1')
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(1500)
  const after = await page.locator(S + 'section[aria-label="Resultado"]').innerText()
  ok(
    'sem cofre, a senha não sobrevive ao reinício (erro claro)',
    /sem senha guardada/.test(after),
    after.slice(0, 160),
  )

  ok('sem erros de console', errors.length === 0, errors.slice(0, 3).join(' | '))
  await app.close()
  console.log(failed ? `\n${failed} FALHA(S)` : '\nTUDO OK')
  server.close()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
