const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('marca-e-xml')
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
const POM = `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <dependencies>
    <dependency scope="test"><artifactId>junit</artifactId><version>4.13</version></dependency>
    <dependency><artifactId>gson</artifactId><version>2.10</version></dependency>
  </dependencies>
</project>`
const TISS =
  '<?xml version="1.0"?><ans:mensagemTISS xmlns:ans="http://www.ans.gov.br/padroes/tiss/schemas"><ans:cabecalho><ans:identificacaoTransacao><ans:tipoTransacao>ENVIO_LOTE_GUIAS</ans:tipoTransacao></ans:identificacaoTransacao><ans:Padrao>4.01.00</ans:Padrao></ans:cabecalho></ans:mensagemTISS>'

;(async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = []
  const watch = (p) => {
    p.on('pageerror', (e) => errors.push(String(e)))
    p.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  }
  watch(page)
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)

  // ---------- nome e pasta de dados
  const info = await app.evaluate(({ app, BrowserWindow }) => ({
    name: app.getName(),
    userData: app.getPath('userData'),
    title: BrowserWindow.getAllWindows()[0].getTitle(),
  }))
  ok('nome do app é All in One Dev', info.name === 'All in One Dev', info.name)
  ok('pasta de dados continua "Dev Suite"', path.basename(info.userData) === 'Dev Suite', info.userData)
  ok(
    'título da janela',
    /All in One Dev/.test(info.title) || (await page.title()) === 'All in One Dev',
    `${info.title} | ${await page.title()}`,
  )
  ok(
    'menu lateral: XML sem TISS no nome',
    (await page.locator('nav[aria-label="Navegação"]').innerText()).split('\n').includes('XML'),
  )

  // ---------- logo
  await nav(page, 'Ajustes')
  await page.waitForTimeout(500)
  const logo = () => page.locator('nav[aria-label="Navegação"] [aria-label^="Logo:"]').first()
  ok(
    'logo padrão: marca do relatório (joao.dev)',
    /joao\.dev|All in One Dev/.test(await logo().innerText()),
    await logo().innerText(),
  )
  await page.getByRole('radio', { name: /^Texto/ }).check()
  await page.getByLabel('Texto da logo').fill('acme.io')
  await page.waitForTimeout(300)
  ok('logo em texto aparece no menu', (await logo().innerText()) === 'acme.io')
  ok('destaque depois do ponto', (await logo().locator('.text-accent').innerText()) === '.io')
  await page
    .getByLabel('Arquivo da imagem da logo')
    .setInputFiles(require('node:path').join(__dirname, 'fixtures', 'logo.png'))
  await page.waitForTimeout(500)
  ok('imagem vira a logo', (await logo().locator('img').count()) === 1)
  await page.getByLabel('Texto ao lado da imagem').fill('acme')
  await page.getByText('Usar também como ícone da janela e da bandeja').click()
  await page.waitForTimeout(500)
  await page
    .locator('section#ajustes-aparencia')
    .screenshot({ path: OUT + '/1-logo-ajustes.png' })
    .catch(async () => page.screenshot({ path: OUT + '/1-logo-ajustes.png' }))
  await page.screenshot({ path: OUT + '/2-logo-menu.png' })
  await page.waitForTimeout(800)
  const brandFile = path.join(root, '.devsuite', 'brand.json')
  ok(
    'logo gravada nos dados da biblioteca (backup)',
    fs.existsSync(brandFile) && fs.readFileSync(brandFile, 'utf8').includes('data:image/png'),
  )
  ok('ícone pedido sem erro', errors.length === 0, errors.join(' | '))

  // ---------- XML qualquer
  fs.writeFileSync(path.join(root, 'XML', 'pom.xml'), POM)
  fs.writeFileSync(path.join(root, 'XML', 'lote.xml'), TISS)
  await nav(page, 'XML')
  await page.waitForTimeout(700)
  const X = 'div[data-tool="xml"] '
  await page
    .locator(X + '[role="treeitem"], ' + X + 'button')
    .filter({ hasText: /^pom\.xml$/ })
    .first()
    .click()
  await page.waitForTimeout(500)
  const head = await page.locator(X + 'header.border-b').innerText()
  ok(
    'título "XML" e sem selo TISS no pom',
    /^XML/.test(head.trim()) && !/TISS/.test(head),
    head.replace(/\n/g, ' | '),
  )
  await page.locator(X).getByRole('button', { name: 'Validar', exact: true }).click()
  await page.waitForTimeout(400)
  ok('pom válido', /válido/.test(await page.locator(X + 'header.border-b').innerText()))
  await page.locator(X + '[role="tab"]:has-text("XPath")').click()
  await page.getByLabel('Expressão XPath').fill("//*[local-name()='dependency']/@scope")
  await page.waitForTimeout(400)
  let res = await page
    .locator(X + 'ul[aria-label="Resultados do XPath"]')
    .innerText()
    .catch(() => '')
  ok('XPath com local-name()', /@scope/.test(res) && /test/.test(res), res.replace(/\n/g, ' | '))
  await page.getByLabel('Expressão XPath').fill("count(//*[local-name()='version'])")
  await page.waitForTimeout(400)
  res = await page
    .locator(X + 'ul[aria-label="Resultados do XPath"]')
    .innerText()
    .catch(() => '')
  ok('XPath conta', /\b2\b/.test(res), res.replace(/\n/g, ' | '))
  await page.screenshot({ path: OUT + '/3-xpath.png' })
  await page.locator(X + '[role="tab"]:has-text("Resumo")').click()
  await page.waitForTimeout(300)
  const sum = await page.locator(X).innerText()
  ok(
    'resumo genérico: raiz, namespace e tags',
    /project/.test(sum) && /maven\.apache\.org/.test(sum) && /artifactId/.test(sum) && !/Lote TISS/.test(sum),
  )
  await page.screenshot({ path: OUT + '/4-resumo.png' })
  // JSON
  await page
    .locator(X + 'header.border-b')
    .getByRole('button', { name: 'Mais ações' })
    .click()
    .catch(() => {})
  await page.waitForTimeout(200)
  const jsonItem = page.getByRole('menuitem', { name: /Converter para JSON/ })
  if (await jsonItem.count()) {
    await jsonItem.click()
    await page.waitForTimeout(800)
  }
  const codeText = await page
    .locator('div[data-tool="code"] .cm-content')
    .first()
    .innerText()
    .catch(() => '')
  ok(
    'converteu para JSON e abriu no Código',
    /"artifactId": "junit"/.test(codeText) && /"@scope": "test"/.test(codeText),
    codeText.slice(0, 80),
  )
  // TISS
  await nav(page, 'XML')
  await page.waitForTimeout(400)
  await page
    .locator(X + 'button')
    .filter({ hasText: /^lote\.xml$/ })
    .first()
    .click()
  await page.waitForTimeout(400)
  ok('TISS reconhecido sozinho', /TISS 4\.01\.00/.test(await page.locator(X + 'header.border-b').innerText()))
  await page.locator(X).getByRole('button', { name: 'Validar', exact: true }).click()
  await page.waitForTimeout(400)
  ok('validação TISS rodou', /erro|aviso/.test(await page.locator(X + 'header.border-b').innerText()))
  await page.locator(X + '[role="tab"]:has-text("Resumo")').click()
  await page.waitForTimeout(300)
  ok(
    'resumo com o lote TISS',
    /Lote TISS 4\.01\.00/.test(await page.locator(X).innerText()) &&
      /ENVIO_LOTE_GUIAS/.test(await page.locator(X).innerText()),
  )
  await page.screenshot({ path: OUT + '/5-tiss.png' })

  // ---------- Propostas recarregam com rascunho de fora
  await nav(page, 'Propostas')
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: 'Nova proposta' }).first().click()
  await page.waitForTimeout(200)
  await page.locator('div[data-tool="proposals"]').getByLabel('Título', { exact: true }).fill('Minha')
  await page.waitForTimeout(900)
  const file = path.join(root, 'Propostas', 'propostas.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  data.proposals.unshift({
    ...data.proposals[0],
    id: 'pr-externa',
    number: '2026-099',
    title: 'Rascunho do assistente',
  })
  fs.writeFileSync(file, JSON.stringify(data))
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.send('proposals:changed'),
  )
  await page.waitForTimeout(800)
  await page.locator('div[data-tool="proposals"]').getByRole('button', { name: 'Todas' }).click()
  ok(
    'tela de Propostas mostra o rascunho novo sem reabrir',
    /Rascunho do assistente/.test(await page.locator('div[data-tool="proposals"]').innerText()),
  )

  ok('sem erros de console', errors.length === 0, errors.slice(0, 3).join(' | '))
  await app.close()

  // reabrir: logo continua
  app = await launch()
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  watch(page)
  await page.waitForTimeout(1800)
  ok(
    'logo continua depois de reabrir',
    (await page.locator('nav[aria-label="Navegação"] [aria-label^="Logo:"] img').count()) === 1,
  )
  ok(
    'biblioteca continua a mesma',
    (await page.evaluate(async () => (await window.api.library.info()).root)) === root,
  )
  await page.screenshot({ path: OUT + '/6-reaberto.png' })
  await app.close()
  console.log(failed ? `\n${failed} FALHA(S)` : '\nTUDO OK')
})().catch((e) => {
  console.error('ERRO', e)
  process.exit(1)
})
