/**
 * Gera as capturas de tela do README (docs/screenshots/*.png) com dados de
 * exemplo, numa pasta temporária: nada encosta nos seus dados reais.
 *
 *   npm run screenshots
 *
 * Precisa do build em out/ (npm run build). A tela do SQL só sai se houver um
 * MySQL de teste com os dados de e2e/fixtures/mysql.sql em AIO_E2E_MYSQL.
 * No Linux sem tela: xvfb-run -a npm run screenshots
 */
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const http = require('node:http')
const cp = require('node:child_process')
const { _electron, ARGS, ELECTRON, testEnv } = require('../e2e/lib.cjs')

const BASE = path.resolve(__dirname, '..', 'docs', 'screenshots')
/** As mesmas telas, com os mesmos dados, em cada tema: docs/screenshots/<tema>/. */
const THEMES = [
  ['escuro', null],
  ['claro', 'Papel'],
]
let OUT = BASE
const SIZE = { width: 1440, height: 900 }
const only = process.argv.slice(2)
const today = new Date()
const ym = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
const day = (d) => `${ym}-${String(d).padStart(2, '0')}`
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- "modelo" de mentira (protocolo do OpenRouter)
let script = []
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
const chunk = (delta, finish = null) => ({
  id: 'x',
  object: 'chat.completion.chunk',
  created: 1,
  model: 'exemplo',
  choices: [{ index: 0, delta, finish_reason: finish }],
  ...(finish ? { usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } } : {}),
})
let calls = 0
const fakeModel = http.createServer((req, res) => {
  req.resume()
  req.on('end', () => {
    const step = script.shift() ?? 'Pronto.'
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (typeof step === 'string') {
      res.end(sse([chunk({ role: 'assistant', content: step }), chunk({}, 'stop')]))
    } else {
      const tool_calls = step.map(([name, args], index) => ({
        index,
        id: `c${++calls}`,
        type: 'function',
        function: { name, arguments: JSON.stringify(args) },
      }))
      res.end(sse([chunk({ role: 'assistant', content: null, tool_calls }), chunk({}, 'tool_calls')]))
    }
  })
})

// ---------------------------------------------------------------- API de exemplo para o cliente HTTP
const api = http.createServer((req, res) => {
  req.resume()
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        total: 3,
        pagina: 1,
        pedidos: [
          { id: 1042, cliente: 'Ana Souza', total: 189.9, status: 'pago', itens: 3 },
          { id: 1043, cliente: 'Bruno Lima', total: 74.5, status: 'enviado', itens: 1 },
          { id: 1044, cliente: 'Carla Dias', total: 312.0, status: 'pendente', itens: 5 },
        ],
      }),
    )
  })
})

// ---------------------------------------------------------------- repositórios de exemplo
const reposRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-repos-'))
const client = path.join(reposRoot, 'Loja Exemplo')
const git = (cwd, ...args) =>
  cp.execFileSync('git', args, {
    cwd,
    stdio: 'pipe',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Dev',
      GIT_AUTHOR_EMAIL: 'dev@exemplo.com',
      GIT_COMMITTER_NAME: 'Dev',
      GIT_COMMITTER_EMAIL: 'dev@exemplo.com',
    },
  })
for (const [name, msg] of [
  ['api', 'feat: listagem de pedidos com filtro'],
  ['site', 'fix: carrinho perdia o cupom'],
  ['painel', 'chore: atualiza dependências'],
]) {
  const dir = path.join(client, name)
  fs.mkdirSync(dir, { recursive: true })
  git(dir, 'init', '-q', '-b', 'main')
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify(
      {
        name,
        scripts: {
          dev: 'node -e "console.log(\'ok\')"',
          test: 'node -e "console.log(\'12 testes ok\')"',
          lint: 'node -e ""',
        },
      },
      null,
      2,
    ),
  )
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', msg)
}
fs.writeFileSync(path.join(client, 'site', 'checkout.ts'), '// em andamento\n')

// ---------------------------------------------------------------- conteúdo da biblioteca
const NOTE = `---
tags: [api, ideia]
---
# Cache dos pedidos

O endpoint \`/v1/pedidos\` responde em ~800 ms no horário de pico.

## Ideia

- Cache de **60 s** por cliente no Redis
- Invalidar quando o pedido muda de status
- Medir antes e depois no painel

\`\`\`ts
const chave = \`pedidos:\${clienteId}:\${pagina}\`
const emCache = await redis.get(chave)
if (emCache) return JSON.parse(emCache)
\`\`\`

> Conferir com o time se 60 s é aceitável para o status "enviado".
`
const WIKI_HOME = `# Arquitetura da loja

Visão geral dos serviços. Detalhes do pagamento em [[Pagamentos]].

\`\`\`mermaid
flowchart LR
  Site --> API
  API --> Banco[(MySQL)]
  API --> Fila[[Fila de e-mails]]
  API --> Pagamentos
\`\`\`

## Serviços

| Serviço | Linguagem | Dono |
| --- | --- | --- |
| API | Node + TypeScript | Time de produto |
| Site | Next.js | Time de produto |
| Painel | React | Operações |

- [x] Separar o envio de e-mails em fila
- [ ] Mover as imagens para o CDN
`
const WIKI_PAY = `# Pagamentos

Integração com o gateway. Volta para [[Arquitetura da loja]].

1. O site cria o pedido na API.
2. A API pede a cobrança ao gateway.
3. O webhook confirma e o pedido vira **pago**.
`
const ADR = `---
tipo: ADR
status: Approved
autor: Dev
criado: ${day(3)}
tags: [api, cache]
---
# ADR-007: Cache de pedidos no Redis

## Contexto

A listagem de pedidos é a tela mais usada do painel e responde em ~800 ms no pico.

## Decisão

Guardar a primeira página de cada cliente no Redis por 60 segundos e apagar a chave quando um pedido do cliente muda.

## Consequências

- A listagem cai para ~40 ms quando está em cache.
- Um pedido pode aparecer com o status antigo por até 60 s se a invalidação falhar.
- Mais um serviço para monitorar.

## Alternativas consideradas

| Opção | Por que não |
| --- | --- |
| Índice novo no MySQL | Ajuda, mas não resolve o pico |
| Paginação por cursor | Muda o contrato do app |
`
const ORDER_JSON = JSON.stringify({
  id: 1042,
  cliente: { nome: 'Ana Souza', email: 'ana@exemplo.com', vip: true },
  itens: [
    { sku: 'CAF-250', nome: 'Café em grãos 250 g', qtd: 2, preco: 39.9 },
    { sku: 'XIC-01', nome: 'Xícara de cerâmica', qtd: 1, preco: 110.1 },
  ],
  entrega: { cep: '01310-100', prazo_dias: 3 },
  total: 189.9,
})
const POM = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>com.exemplo</groupId>
  <artifactId>loja-api</artifactId>
  <version>1.4.0</version>
  <dependencies>
    <dependency>
      <groupId>org.springframework.boot</groupId>
      <artifactId>spring-boot-starter-web</artifactId>
      <version>3.3.2</version>
    </dependency>
    <dependency>
      <groupId>org.junit.jupiter</groupId>
      <artifactId>junit-jupiter</artifactId>
      <version>5.10.2</version>
      <scope>test</scope>
    </dependency>
  </dependencies>
</project>
`
const SCHEMA = `CREATE TABLE clientes (
  id INT PRIMARY KEY,
  nome VARCHAR(100) NOT NULL,
  email VARCHAR(120) UNIQUE
);
CREATE TABLE produtos (
  id INT PRIMARY KEY,
  nome VARCHAR(120) NOT NULL,
  preco DECIMAL(10,2) NOT NULL
);
CREATE TABLE pedidos (
  id INT PRIMARY KEY,
  cliente_id INT NOT NULL,
  status VARCHAR(20) NOT NULL,
  criado_em DATETIME NOT NULL,
  FOREIGN KEY (cliente_id) REFERENCES clientes(id)
);
CREATE TABLE itens_pedido (
  id INT PRIMARY KEY,
  pedido_id INT NOT NULL,
  produto_id INT NOT NULL,
  quantidade INT NOT NULL,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id),
  FOREIGN KEY (produto_id) REFERENCES produtos(id)
);`
const HTTP_FILE = `### Listar pedidos
GET {{baseUrl}}/v1/pedidos?status=aberto
Accept: application/json

### Criar pedido
POST {{baseUrl}}/v1/pedidos
Content-Type: application/json

{ "cliente_id": 7, "itens": [{ "sku": "CAF-250", "qtd": 2 }] }
`

function writeLibrary(root) {
  const put = (rel, text) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), text)
  }
  put('Notas/Loja/Cache dos pedidos.md', NOTE)
  put(
    'Notas/Loja/Reunião de planejamento.md',
    '---\ntags: [reunião]\n---\n# Planejamento\n\n- Prioridade: checkout\n',
  )
  put('Notas/Pessoal/Livros.md', '# Livros\n\n- Designing Data-Intensive Applications\n')
  put('Wiki/loja/Arquitetura da loja.md', WIKI_HOME)
  put('Wiki/loja/Pagamentos.md', WIKI_PAY)
  put('Docs/Loja/ADR-007 Cache de pedidos.md', ADR)
  put('Codigo/pedido.json', ORDER_JSON)
  put('XML/pom.xml', POM)
  put('HTTP/loja/pedidos.http', HTTP_FILE)
}

// ---------------------------------------------------------------- telas
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()
const shot = async (page, name) => {
  await page.mouse.move(SIZE.width - 5, SIZE.height - 5)
  await wait(300)
  await page.screenshot({ path: path.join(OUT, name + '.png') })
  console.log('  ✓', name)
}
const want = (name) => only.length === 0 || only.some((o) => name.includes(o))

async function capture(theme, themeLabel) {
  OUT = path.join(BASE, theme)
  fs.mkdirSync(OUT, { recursive: true })
  console.log(`Tema ${theme}:`)
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-shots-'))
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: testEnv(home, {
      OPENROUTER_API_KEY: 'sk-or-exemplo-0000000000000000',
      OPENROUTER_BASE_URL: `http://127.0.0.1:${fakeModel.address().port}/api/v1`,
    }),
  })
  await app.evaluate(({ dialog, shell }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    shell.openPath = async () => ''
    shell.openExternal = async () => {}
  }, client)
  const page = await app.firstWindow()
  await page.setViewportSize(SIZE)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  writeLibrary(root)
  if (themeLabel) {
    await page.keyboard.press('Control+,')
    await wait(500)
    await page.locator(`[role=radio]:has-text("${themeLabel}")`).first().click()
    await wait(600)
  }

  // Horas: dois projetos e o mês com lançamentos
  const entries = [
    [1, 'Listagem de pedidos com filtro por status', 300],
    [2, 'Revisão do PR do carrinho e testes do cupom', 180],
    [3, 'ADR do cache de pedidos', 120],
    [4, 'Cache no Redis e invalidação por evento', 360],
    [7, 'Reunião de planejamento + estimativas', 90],
    [8, 'Correção: cupom sumia no checkout', 240],
    [9, 'Painel: gráfico de pedidos por dia', 300],
    [10, 'Deploy e acompanhamento', 150],
  ].map(([d, title, minutes]) => ({
    date: day(d),
    kind: 'work',
    title,
    minutes,
    details: '',
    detailsInPdf: false,
  }))
  await page.evaluate(async (entries) => {
    const h = window.api.hours
    const loja = await h.saveProject({
      name: 'Loja Exemplo · API',
      client: 'Loja Exemplo',
      billing: 'hourly',
      service: 'Full Stack',
      hourlyRate: 150,
    })
    await h.saveProject({
      name: 'Clínica Aurora',
      client: 'Clínica Aurora',
      billing: 'fixed',
      fixedAmount: 6000,
      trackHours: true,
    })
    for (const e of entries) await h.addEntry(loja.id, e)
  }, entries)

  // Foco: tarefas
  await nav(page, 'Foco')
  await wait(500)
  const task = page.locator('[data-tool="focus"] input[aria-label="Nova tarefa"]')
  for (const t of [
    'Revisar PR do checkout',
    'Escrever testes do cache',
    'Responder o time de operações',
    'Atualizar o README',
  ]) {
    await task.fill(t)
    await task.press('Enter')
    await wait(150)
  }
  await page
    .locator('[data-tool="focus"] li', { hasText: 'Responder o time' })
    .locator('input[type=checkbox]')
    .check()
    .catch(() => {})

  if (want('inicio')) {
    await nav(page, 'Início')
    await wait(900)
    // Duas das tarefas entram no dia, com duração.
    const home = page.locator('div[data-tool="home"]')
    await home.getByRole('button', { name: /Revisar PR do checkout/ }).click()
    await home.getByRole('button', { name: 'Nova atividade' }).click()
    for (const t of ['Tela de pedidos com filtro 2h', 'Reunião com a Clínica Aurora 45min tarde']) {
      await home.getByRole('textbox', { name: 'Nova atividade' }).fill(t)
      await page.keyboard.press('Enter')
    }
    await home.getByRole('button', { name: 'Nova atividade' }).click()
    await wait(400)
    await shot(page, '01-inicio')
  }
  if (want('horas')) {
    await nav(page, 'Horas')
    await wait(700)
    await page
      .locator('[data-tool="hours"] button', { hasText: 'Loja Exemplo · API' })
      .first()
      .click()
      .catch(() => {})
    await wait(700)
    await shot(page, '02-horas')
  }
  if (want('assistente')) {
    await nav(page, 'Assistente')
    await wait(600)
    script = [
      [['horas_resumo', { projeto: 'Loja Exemplo · API', mes: ym }]],
      [['buscar_texto', { texto: 'cache', pasta: '' }]],
      `Neste mês você lançou **8 dias** na *Loja Exemplo · API*, somando **29 h** (R$ 4.350,00).\n\nO que mais tomou tempo:\n\n| Tema | Horas |\n| --- | --- |\n| Cache de pedidos (ADR + Redis) | 8 h |\n| Listagem e painel de pedidos | 10 h |\n| Checkout e cupom | 7 h |\n\nAchei a nota **Cache dos pedidos** e o **ADR-007** com o mesmo assunto. Quer que eu escreva um resumo do mês para mandar ao cliente?`,
    ]
    const q = page.getByLabel('Pergunta', { exact: true })
    await q.fill('Quanto trabalhei na Loja este mês e no quê?')
    await q.press('Enter')
    await wait(3500)
    await shot(page, '03-assistente')
  }
  if (want('notas')) {
    await nav(page, 'Notas')
    await wait(600)
    await page
      .locator('[data-tool="notes"] button:visible', { hasText: 'Loja' })
      .first()
      .click()
      .catch(() => {})
    await wait(300)
    await page
      .locator('[data-tool="notes"] :is(button,li,a):visible', { hasText: 'Cache dos pedidos' })
      .first()
      .click()
    await wait(900)
    await shot(page, '04-notas')
  }
  if (want('wiki')) {
    await nav(page, 'Wiki')
    await wait(600)
    const note = page.locator('[data-tool="wiki"] button:visible', { hasText: 'Arquitetura da loja' }).first()
    if (!(await note.isVisible())) {
      await page.locator('[data-tool="wiki"] button:visible', { hasText: /^loja/i }).first().click() // prettier-ignore
      await wait(300)
    }
    await note.click()
    await wait(2000)
    await shot(page, '05-wiki')
  }
  if (want('docs')) {
    await nav(page, 'Docs')
    await wait(700)
    const docs = page.locator('div[data-tool="docs"]')
    await docs.locator('button[aria-expanded="false"]', { hasText: 'Loja' }).first().click()
    await docs
      .getByRole('button', { name: /ADR-007/ })
      .first()
      .click()
    await wait(1200)
    await shot(page, '06-docs')
  }
  if (want('foco')) {
    await nav(page, 'Foco')
    await wait(500)
    await shot(page, '07-foco')
  }
  if (want('propostas')) {
    await nav(page, 'Propostas')
    await wait(500)
    await page.getByRole('button', { name: 'Nova proposta' }).first().click()
    await wait(300)
    const T = 'div[data-tool="proposals"] '
    const tool = page.locator('div[data-tool="proposals"]')
    await tool.getByLabel('Título', { exact: true }).fill('Loja Exemplo · app de fidelidade')
    await tool.getByLabel('Cliente', { exact: true }).fill('Loja Exemplo')
    await tool.getByLabel('A quem vai').fill('A/C: Marina, gerente de produto')
    for (const [label, value] of [
      ['Valor por hora', '150'],
      ['Entrada', '30'],
      ['Prazo', '6'],
    ]) {
      const input = page.locator(T + `label:has-text("${label}") input`)
      await input.fill(value)
      await input.blur()
    }
    const steps = [
      ['Descoberta e protótipo', 'Entrevistas, fluxos e protótipo navegável aprovado', '20'],
      ['API de pontos e resgates', 'Regras de pontuação, extrato e resgate', '64'],
      ['Telas no app', 'Extrato, catálogo de prêmios e resgate', '56'],
      ['Testes, ajustes e publicação', 'Testes ponta a ponta e publicação nas lojas', '24'],
    ]
    for (let i = 0; i < steps.length; i++) {
      if (i > 0)
        await tool.getByRole('group', { name: 'Total' }).getByRole('button', { name: 'Etapa' }).click()
      await page.getByLabel(`Título da etapa ${i + 1}`).fill(steps[i][0])
      await page.getByLabel(`Descrição da etapa ${i + 1}`).fill(steps[i][1])
      const h = page.getByLabel(`Horas da etapa ${i + 1}`)
      await h.fill(steps[i][2])
      await h.blur()
    }
    await tool
      .getByLabel('Contexto')
      .fill('Clientes compram uma vez e não voltam; o programa de pontos quer trazer a segunda compra.')
    await wait(900)
    await page
      .locator(T + 'fieldset')
      .first()
      .evaluate((el) => el.parentElement.scrollTo(0, 0))
    await shot(page, '08-propostas')
  }
  if (want('projetos')) {
    await nav(page, 'Projetos')
    await wait(500)
    await page
      .locator('[data-tool="projects"]')
      .getByRole('button', { name: 'Adicionar pasta' })
      .first()
      .click()
    await page.locator('#dialog-input').fill('Loja Exemplo')
    await page.keyboard.press('Enter')
    await wait(3000)
    await page
      .locator('[data-tool="projects"] button[title*="npm run test"]')
      .first()
      .click()
      .catch(() => {})
    await wait(2500)
    await shot(page, '09-projetos')
  }
  if (want('http')) {
    await nav(page, 'HTTP')
    await wait(600)
    const H = '[data-tool="http"] '
    await page.locator(H).getByRole('button', { name: 'Ambientes' }).click()
    const ed = page.locator('dialog[open]')
    await ed.locator('label:has-text("Nome") input').first().fill('Loja · local')
    await ed.getByLabel('Valor da variável 1').fill(`http://127.0.0.1:${api.address().port}`)
    await ed.getByRole('button', { name: 'Salvar' }).click()
    await wait(300)
    await ed
      .getByRole('button', { name: 'Fechar' })
      .click()
      .catch(() => {})
    await wait(300)
    if (!(await page.locator(H + 'button:visible', { hasText: 'pedidos.http' }).count())) {
      await page.locator(H + 'button:visible', { hasText: /^loja/i }).first().click() // prettier-ignore
      await wait(300)
    }
    await page
      .locator(H + 'button:visible', { hasText: 'pedidos.http' })
      .first()
      .click()
    await wait(800)
    await page
      .locator(H + 'ul[aria-label="Requisições deste arquivo"] button')
      .first()
      .click()
    await wait(300)
    await page.locator(H).getByRole('button', { name: 'Enviar', exact: true }).click()
    await wait(1500)
    await shot(page, '10-http')
  }
  if (want('sql') && process.env.AIO_E2E_MYSQL) {
    const u = new URL(process.env.AIO_E2E_MYSQL)
    await page.evaluate(async (c) => window.api.sql.save(c), {
      project: 'Assinatura digital',
      env: 'dev',
      engine: 'mysql',
      host: u.hostname,
      port: Number(u.port || 3306),
      user: decodeURIComponent(u.username),
      password: decodeURIComponent(u.password),
      database: u.pathname.slice(1),
      ssl: false,
      sslVerify: true,
      sslCa: '',
      previewWrites: true,
      agent: 'schema',
      masks: [],
      lockByDefault: false,
    })
    await nav(page, 'SQL')
    await wait(800)
    const S = '[data-tool="sql"] '
    const tree = page.locator(S + 'ul[aria-label="Conexões"]')
    await tree
      .getByRole('button', { name: /dev · / })
      .first()
      .click()
    await wait(500)
    await tree
      .getByRole('button', { name: 'Ver tabelas' })
      .first()
      .click()
      .catch(() => {})
    await wait(1200)
    await tree
      .getByRole('button', { name: 'Colunas de envelope_signers' })
      .click()
      .catch(() => {})
    await wait(600)
    const editor = page.locator(S + '.cm-content')
    await editor.click()
    await page.keyboard.press('Control+A')
    await page.keyboard.type(
      'SELECT e.status, COUNT(*) AS envelopes, COUNT(s.id) AS assinantes\nFROM envelopes e\nLEFT JOIN envelope_signers s ON s.envelope_id = e.id\nGROUP BY e.status\nORDER BY envelopes DESC;',
    )
    await page.keyboard.press('Control+Enter')
    await wait(1800)
    await shot(page, '11-sql')
  }
  if (want('codigo')) {
    await nav(page, 'Código')
    await wait(600)
    const C = '[data-tool="code"] '
    await page
      .locator(C + 'button:visible', { hasText: 'pedido.json' })
      .first()
      .click()
      .catch(() => {})
    await wait(800)
    await page
      .locator(C + 'button:visible:has-text("Formatar")')
      .first()
      .click()
      .catch(() => {})
    await wait(300)
    await page
      .locator(C + '[role="tab"]:visible', { hasText: 'Árvore' })
      .first()
      .click()
      .catch(() => {})
    await wait(800)
    await shot(page, '12-codigo')
  }
  if (want('xml')) {
    await nav(page, 'XML')
    await wait(700)
    const X = '[data-tool="xml"] '
    await page
      .locator(X + 'button:visible', { hasText: /^pom\.xml$/ })
      .first()
      .click()
    await wait(600)
    await page
      .locator(X)
      .getByRole('button', { name: 'Validar', exact: true })
      .click()
      .catch(() => {})
    await page.locator(X + '[role="tab"]:has-text("XPath")').click()
    await page.getByLabel('Expressão XPath').fill("//*[local-name()='artifactId']")
    await wait(700)
    await shot(page, '13-xml')
  }
  if (want('diagramas')) {
    await nav(page, 'Diagramas')
    await wait(700)
    const D = '[data-tool="diagrams"] '
    await page
      .locator(D + 'button[title="Editor de codigo"]')
      .first()
      .click()
    await wait(300)
    await page.locator(D + 'textarea[placeholder^="CREATE TABLE"]').fill(SCHEMA)
    await page
      .locator(D + 'button:has-text("Importar SQL"), ' + D + 'button:has-text("Substituir com SQL")')
      .first()
      .click()
    await wait(1500)
    await page
      .locator(D + 'button[title="Lista de tabelas"]')
      .first()
      .click()
      .catch(() => {})
    await page
      .locator(D + 'button[aria-label="Mais ações"]')
      .first()
      .click()
    await page.getByRole('menuitem', { name: 'Organizar automaticamente' }).click()
    await wait(1500)
    await page
      .locator(D + '.react-flow__controls-fitview')
      .first()
      .click()
      .catch(() => {})
    await wait(800)
    await shot(page, '14-diagramas')
  }
  if (want('paleta')) {
    await nav(page, 'Início')
    await wait(400)
    await page.keyboard.press('Control+K')
    await wait(300)
    await page.keyboard.type('cache')
    await wait(800)
    await shot(page, '15-paleta')
    await page.keyboard.press('Escape')
  }
  if (want('ajustes')) {
    await page.keyboard.press('Control+,')
    await wait(800)
    await shot(page, '16-ajustes')
  }

  if (errors.length) console.log('erros na página:', errors.join(' | '))
  await app.close()
  fs.rmSync(home, { recursive: true, force: true })
}

;(async () => {
  await new Promise((r) => fakeModel.listen(0, '127.0.0.1', r))
  await new Promise((r) => api.listen(0, '127.0.0.1', r))
  for (const [theme, label] of THEMES) await capture(theme, label)
  fakeModel.close()
  api.close()
  fs.rmSync(reposRoot, { recursive: true, force: true })
  console.log(`Capturas em ${path.relative(process.cwd(), BASE)}`)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
