const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  http = require('http'),
  cp = require('child_process')
const OUT = out('projetos')
let failed = 0
const ok = (name, cond, extra = '') => {
  if (!cond) failed++
  console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const launch = () => _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()
const TOKEN = 'tok-harness-9f8e7d6c5b4a'

// repositórios de teste
const reposRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-repos-'))
const client = path.join(reposRoot, 'ClienteA')
const git = (cwd, ...args) =>
  cp.execFileSync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'T',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 'T',
      GIT_COMMITTER_EMAIL: 't@t',
    },
    stdio: 'pipe',
  })
for (const name of ['api', 'site']) {
  const dir = path.join(client, 'Repositories', name)
  fs.mkdirSync(dir, { recursive: true })
  git(dir, 'init', '-q', '-b', 'main')
  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify(
      {
        name,
        scripts: {
          dev: `node -e "console.log('pronto em http://localhost:4321/');setInterval(()=>{},1000)"`,
          test: `node -e "console.log('tests ok ${name}')"`,
        },
      },
      null,
      2,
    ),
  )
  git(dir, 'add', '.')
  git(dir, 'commit', '-q', '-m', `inicio ${name}`)
}
fs.writeFileSync(path.join(client, 'Repositories', 'site', 'novo.txt'), 'mudança sem commit')
fs.writeFileSync(path.join(client, 'gmail pass.txt'), 'x')
fs.writeFileSync(path.join(client, 'envs.txt'), 'x')

;(async () => {
  // servidor local para o cliente HTTP
  const seen = []
  const server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      seen.push({ method: req.method, url: req.url, auth: req.headers.authorization, body })
      res.writeHead(req.method === 'POST' ? 201 : 200, { 'content-type': 'application/json' })
      res.end(
        JSON.stringify({
          total: 2,
          eco: req.headers.authorization,
          guias: [
            { numero: '2026-118734', tipo: 'SP/SADT', valor: 412.5, automatica: true },
            { numero: '2026-118802', tipo: 'Consulta', valor: 96, automatica: false },
          ],
        }),
      )
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`

  const app = await launch()
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  fs.mkdirSync(userData, { recursive: true })
  fs.writeFileSync(path.join(userData, '.env'), `OPENROUTER_API_KEY=sk-or-nao-pode\nTEST_TOKEN=${TOKEN}\n`)
  await app.evaluate(
    ({ dialog, shell }, folder) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      shell.openPath = async () => ''
      shell.showItemInFolder = () => {}
      shell.openExternal = async () => {}
    },
    path.join(client, 'Repositories'),
  )

  // ---------------- Projetos
  await nav(page, 'Projetos')
  await page.waitForTimeout(500)
  const P = 'div[data-tool="projects"] '
  await page.screenshot({ path: OUT + '/1-vazio.png' })
  await page.locator(P).getByRole('button', { name: 'Adicionar pasta' }).first().click()
  await page.locator('#dialog-input').fill('ClienteA')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(2500)
  const text = async () => page.locator(P).innerText()
  let t = await text()
  ok('achou os 2 repositórios', /api/.test(t) && /site/.test(t) && /2 repositórios/.test(t))
  ok('mostra branch e commit', /main/.test(t) && /inicio api/.test(t))
  ok(
    'site com alteração sem commit',
    /1 (alteraç|arquivo|sem commit)/i.test(t) || /sem commit/i.test(t),
    (t.match(/.*sem commit.*/i) || [''])[0],
  )
  await page.screenshot({ path: OUT + '/2-repos.png' })
  // rodar "test"
  await page
    .locator(P + 'button[title*="npm run test"]')
    .first()
    .click()
  await page.waitForTimeout(2500)
  t = await text()
  ok('saída do comando aparece', /tests ok (api|site)/.test(t))
  // rodar "dev" e parar
  await page
    .locator(P + 'button[title*="npm run dev"]')
    .first()
    .click()
  await page.waitForTimeout(2500)
  t = await text()
  ok('dev rodando e link local detectado', /localhost:4321/.test(t))
  await page.screenshot({ path: OUT + '/3-rodando.png' })
  const running = await page.evaluate(async () =>
    (await window.api.projects.runs()).filter((r) => r.running).map((r) => ({ id: r.id, pid: r.pid })),
  )
  ok('1 processo rodando', running.length === 1, JSON.stringify(running))
  await page
    .locator(P + 'button[title^="Rodando:"]')
    .first()
    .click()
  await page.waitForTimeout(1500)
  const after = await page.evaluate(
    async () => (await window.api.projects.runs()).filter((r) => r.running).length,
  )
  ok('parou ao clicar de novo', after === 0)
  const stray = cp.execSync('pgrep -f "[p]ronto em http://localhost:4321" || true').toString().trim()
  ok('nenhum processo filho sobrando', stray === '', stray)
  // comando próprio
  await page.locator(P).getByRole('button', { name: 'Comandos deste repositório' }).first().click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/4-comandos.png' })
  const dlg = page.locator('dialog[open]')
  const addBtn = dlg.getByRole('button', { name: /Adicionar|Comando|Novo/ }).first()
  await addBtn.click()
  await dlg.getByLabel('Nome do botão').last().fill('oi')
  await dlg.getByLabel('Comando', { exact: true }).last().fill('echo ola-do-comando')
  await dlg.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(1500)
  await page
    .locator(P + 'button[title="echo ola-do-comando"]')
    .first()
    .click()
  await page.waitForTimeout(1500)
  t = await text()
  ok('comando próprio roda', /ola-do-comando/.test(t))
  // caminho desconhecido é recusado
  const refused = await page.evaluate(async () => {
    try {
      await window.api.projects.run('/etc', 'x')
      return 'rodou'
    } catch (e) {
      return String(e)
    }
  })
  ok('pasta fora da lista é recusada', refused !== 'rodou', refused.slice(0, 90))

  // ---------------- Acessos
  await page.locator(P + '[role="tab"]:has-text("Acessos")').click()
  await page.waitForTimeout(800)
  t = await text()
  ok('avisa dos arquivos soltos com credenciais', /gmail pass\.txt/.test(t) && /envs\.txt/.test(t))
  await page.locator(P).getByRole('button', { name: 'Novo acesso' }).click()
  const ad = page.locator('dialog[open]')
  await ad.locator('label:has-text("Sistema") input').fill('AWS · console')
  await ad.locator('label:has-text("Ambiente") input').fill('produção')
  await ad.locator('label:has-text("Login") input').fill('senha: Abc123!@#xyz')
  await ad.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(300)
  ok(
    'recusa campo com cara de senha',
    /Login/.test(await ad.innerText()) && (await ad.isVisible()),
    (
      await ad
        .locator('[role="alert"], .text-danger')
        .first()
        .innerText()
        .catch(() => '')
    ).slice(0, 80),
  )
  await ad.locator('label:has-text("Login") input').fill('joao@joao.dev')
  await ad.locator('label:has-text("Onde está a senha") input').fill('Bitwarden › ClienteA › AWS prod')
  await ad.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(1200)
  t = await text()
  ok('acesso salvo aparece', /AWS · console/.test(t) && /Bitwarden/.test(t))
  const accFile = path.join(root, '.devsuite', 'accesses.json')
  ok(
    'gravado nos dados da biblioteca',
    fs.existsSync(accFile) && fs.readFileSync(accFile, 'utf8').includes('Bitwarden'),
  )
  await page.screenshot({ path: OUT + '/5-acessos.png' })

  // ---------------- HTTP
  await nav(page, 'HTTP')
  await page.waitForTimeout(500)
  const H = 'div[data-tool="http"] '
  await page.screenshot({ path: OUT + '/6-http-vazio.png' })
  await page.locator(H).getByRole('button', { name: 'Criar o primeiro arquivo' }).click()
  await page.waitForTimeout(900)
  ok('criou api.http com o modelo', fs.existsSync(path.join(root, 'HTTP', 'api.http')))
  ok(
    'lista as 2 requisições do modelo',
    (await page.locator(H + 'ul[aria-label="Requisições deste arquivo"] li').count()) === 2,
  )
  // ambiente
  await page.locator(H).getByRole('button', { name: 'Ambientes' }).click()
  const ed = page.locator('dialog[open]')
  await ed.locator('label:has-text("Nome") input').first().fill('ClienteA · local')
  await ed.getByLabel('Valor da variável 1').fill(base)
  await ed.getByRole('button', { name: 'Variável', exact: true }).click()
  await ed.getByLabel('Nome da variável 2').fill('token')
  await ed.getByLabel('Valor da variável 2').fill(TOKEN)
  await ed.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(300)
  ok(
    'recusa token escrito no ambiente',
    /segredo/.test(
      await ed
        .locator('[role="alert"]')
        .innerText()
        .catch(() => ''),
    ),
  )
  await ed.getByLabel('Variável 2 é segredo').check()
  await ed.getByLabel('Valor da variável 2').fill('OPENROUTER_API_KEY')
  await ed.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(300)
  ok(
    'recusa a chave do próprio app',
    /próprio app/.test(
      await ed
        .locator('[role="alert"]')
        .innerText()
        .catch(() => ''),
    ),
  )
  await ed.getByLabel('Valor da variável 2').fill('TEST_TOKEN')
  await page.screenshot({ path: OUT + '/7-ambientes.png' })
  await ed.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(400)
  await ed.getByRole('button', { name: 'Fechar' }).click()
  await page.waitForTimeout(300)
  // conteúdo
  const src = `### Listar guias\nGET {{baseUrl}}/v1/guias?status=aberta\nAuthorization: Bearer {{token}}\nAccept: application/json\n\n### Criar guia\nPOST {{baseUrl}}/v1/guias\nAuthorization: Bearer {{token}}\nContent-Type: application/json\n\n{ "tipo": "consulta" }\n`
  await page
    .locator(H + '.cm-content')
    .first()
    .click()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(src)
  await page.waitForTimeout(1200)
  ok(
    'salvou sozinho o arquivo',
    fs.readFileSync(path.join(root, 'HTTP', 'api.http'), 'utf8').includes('### Criar guia'),
  )
  const list = page.locator(H + 'ul[aria-label="Requisições deste arquivo"] button')
  await list.nth(0).click()
  await page.waitForTimeout(300)
  const urlBar = await page.locator(H + '[aria-label="Endereço que será chamado"]').innerText()
  ok('endereço resolvido com o ambiente', urlBar.includes(base + '/v1/guias?status=aberta'), urlBar)
  const vars = await page.locator(H + '[aria-label="Variáveis do ambiente"]').innerText()
  ok(
    'segredo aparece só como nome',
    vars.includes('(TEST_TOKEN)') && !vars.includes(TOKEN) && /nunca salvo/.test(vars),
  )
  await page.keyboard.press('Control+Enter')
  await page.waitForTimeout(1200)
  ok(
    'GET respondeu 200',
    (await page.locator(H + '[aria-label="Status da resposta"]').innerText()).startsWith('200'),
  )
  ok(
    'Ctrl+Enter não mexeu no arquivo',
    (
      await page
        .locator(H + '.cm-content')
        .first()
        .innerText()
    ).includes('aberta\nAuthorization'),
  )
  ok(
    'servidor recebeu o token de verdade',
    seen[0] && seen[0].auth === 'Bearer ' + TOKEN && seen[0].url === '/v1/guias?status=aberta',
    JSON.stringify(seen[0]),
  )
  const whole = await page.locator(H).innerText()
  ok('token não aparece na tela (eco mascarado)', !whole.includes(TOKEN) && whole.includes('Bearer •••'))
  await page.screenshot({ path: OUT + '/8-http-resposta.png' })
  // POST
  await list.nth(1).click()
  await page.waitForTimeout(200)
  await page.locator(H).getByRole('button', { name: 'Enviar', exact: true }).click()
  await page.waitForTimeout(1000)
  ok(
    'POST respondeu 201 com o corpo',
    (await page.locator(H + '[aria-label="Status da resposta"]').innerText()).startsWith('201') &&
      seen[1] &&
      seen[1].body.includes('consulta'),
  )
  // curl
  await page.evaluate(() => {
    window.__copied = ''
    navigator.clipboard.writeText = async (t) => {
      window.__copied = t
    }
  })
  await page.locator(H).getByRole('button', { name: 'Copiar como curl' }).click()
  await page.waitForTimeout(200)
  const curl = await page.evaluate(() => window.__copied)
  ok(
    'curl com $TEST_TOKEN, sem o valor',
    curl.includes('$TEST_TOKEN') && !curl.includes(TOKEN) && curl.includes('curl -X POST'),
    curl.split('\n')[1],
  )
  // tipo TS
  await page.locator(H).getByRole('button', { name: 'Gerar tipo TypeScript' }).click()
  await page.waitForTimeout(300)
  const ts = await page.locator('dialog[open] pre').innerText()
  ok(
    'gera interface TypeScript',
    /interface Resposta/.test(ts) && /guias/.test(ts),
    ts.split('\n').slice(0, 3).join(' '),
  )
  await page.screenshot({ path: OUT + '/9-http-tipo.png' })
  await page.locator('dialog[open]').getByRole('button', { name: 'Fechar' }).click()
  // salvar resposta
  await page.locator(H).getByRole('button', { name: 'Salvar resposta' }).click()
  await page.waitForTimeout(800)
  const savedResp = path.join(root, 'HTTP', 'api.resposta.json')
  ok(
    'resposta salva na pasta HTTP, sem o token',
    fs.existsSync(savedResp) && !fs.readFileSync(savedResp, 'utf8').includes(TOKEN),
  )
  // produção pede confirmação
  await page.locator(H).getByRole('button', { name: 'Ambientes' }).click()
  await page.locator('dialog[open]').getByLabel('É produção').check()
  await page.locator('dialog[open]').getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(300)
  await page.locator('dialog[open]').getByRole('button', { name: 'Fechar' }).click()
  await page.waitForTimeout(300)
  await page
    .locator(H + 'ul[aria-label="Requisições deste arquivo"] button')
    .nth(1)
    .click()
  await page.waitForTimeout(200)
  const before = seen.length
  await page.locator(H).getByRole('button', { name: 'Enviar', exact: true }).click()
  await page.waitForTimeout(600)
  const cd = page.locator('dialog[open]')
  ok(
    'produção: pede confirmação antes do POST',
    /PRODUÇÃO/.test(await cd.innerText()) && seen.length === before,
  )
  await page.screenshot({ path: OUT + '/10-http-producao.png' })
  await cd.getByRole('button', { name: 'Cancelar' }).click()
  await page.waitForTimeout(500)
  ok('cancelar não envia', seen.length === before)
  await page.locator(H).getByRole('button', { name: 'Enviar', exact: true }).click()
  await page.waitForTimeout(500)
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /Enviar POST/ })
    .click()
  await page.waitForTimeout(900)
  ok('confirmar envia', seen.length === before + 1)
  // GET em produção não pergunta
  await page
    .locator(H + 'ul[aria-label="Requisições deste arquivo"] button')
    .nth(0)
    .click()
  await page.waitForTimeout(200)
  await page.locator(H).getByRole('button', { name: 'Enviar', exact: true }).click()
  await page.waitForTimeout(900)
  ok(
    'GET em produção vai direto',
    seen.length === before + 2 && (await page.locator('dialog[open]').count()) === 0,
  )
  // segredo para outro endereço
  const other = await page.evaluate(async () => {
    const env = {
      id: 'x',
      name: 'x',
      production: false,
      vars: { baseUrl: 'https://api.cliente.test', token: 'env:TEST_TOKEN' },
    }
    return window.api.http.send({
      request: {
        method: 'GET',
        url: 'https://outro-lugar.test/x',
        headers: [['Authorization', 'Bearer {{token}}']],
        body: '',
      },
      environment: env,
    })
  })
  ok(
    'token para endereço fora do ambiente pede confirmação',
    other.kind === 'confirm' && /outro-lugar\.test/.test(other.reasons.join(' ')),
  )
  const appKey = await page.evaluate(async () => {
    try {
      await window.api.http.send({
        request: { method: 'GET', url: 'https://x.test/{{k}}', headers: [], body: '' },
        environment: { id: 'x', name: 'x', production: false, vars: { k: 'env:OPENROUTER_API_KEY' } },
      })
      return 'enviou'
    } catch (e) {
      return String(e)
    }
  })
  ok('chave do app nunca sai', /próprio app/.test(appKey), appKey.slice(0, 80))
  const names = await page.evaluate(() => window.api.http.secretNames())
  ok(
    'lista de segredos não inclui a chave do app',
    names.includes('TEST_TOKEN') && !names.some((n) => /OPENROUTER/.test(n)),
    names.join(','),
  )
  // histórico
  await page.locator(H + '[role="tab"]:has-text("Histórico")').click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/11-http-historico.png' })
  // disco
  const envFile = path.join(root, '.devsuite', 'http-environments.json')
  await page.waitForTimeout(600)
  const envText = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : ''
  ok(
    'ambiente gravado com env:TEST_TOKEN e sem o valor',
    envText.includes('env:TEST_TOKEN') && !envText.includes(TOKEN),
  )
  const all = cp.execSync(`grep -rl "${TOKEN}" "${root}" || true`).toString().trim()
  ok('o token não está em nenhum arquivo da biblioteca', all === '', all)
  ok('sem erros de console', errors.length === 0, errors.slice(0, 3).join(' | '))
  await app.close()
  server.close()
  console.log(failed ? `\n${failed} FALHA(S)` : '\nTUDO OK')
})().catch((e) => {
  console.error('ERRO', e)
  process.exit(1)
})
