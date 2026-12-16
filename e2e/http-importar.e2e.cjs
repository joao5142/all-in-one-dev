// HTTP: importar cURL e OpenAPI para um arquivo .http, sem deixar segredo no arquivo.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('http-importar')
let failed = 0
const ok = (name, cond, extra = '') => {
  if (!cond) failed++
  console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1400, height: 880 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const lib = await page.evaluate(async () => window.api.library.info())
  await page.locator('nav[aria-label="Navegação"] button').filter({ hasText: /^HTTP/ }).first().click()
  await page.waitForTimeout(600)

  const H = 'div[data-tool="http"] '
  await page
    .locator(H + 'header')
    .getByRole('button', { name: 'Importar' })
    .click()
  const d = page.locator('dialog[open]')
  await d.getByLabel('Conteúdo para importar').fill(
    `curl -X POST 'https://api.exemplo.com/v1/itens?api_key=chave-real-123' \\
  -H 'Authorization: Bearer token-real-456' \\
  -H 'Content-Type: application/json' \\
  --data-raw '{"nome":"teste","password":"senha-real-789"}'`,
  )
  await page.waitForTimeout(300)
  ok('reconhece o cURL', /cURL · 1 requisição/.test(await d.innerText()))
  ok('avisa dos segredos tirados', /Authorization, api_key, password/.test(await d.innerText()))
  await page.screenshot({ path: OUT + '/1-curl.png' })
  await d.getByLabel('Nome do arquivo').fill('itens')
  await d.getByRole('button', { name: /Criar itens\.http/ }).click()
  await page.waitForTimeout(900)
  const file = path.join(lib.areas.http, 'itens.http')
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''
  ok(
    'arquivo criado com a requisição',
    /POST https:\/\/api\.exemplo\.com\/v1\/itens\?api_key=\{\{api_key\}\}/.test(text),
  )
  ok('nenhum segredo no arquivo', !/chave-real|token-real|senha-real/.test(text), text.slice(0, 200))
  ok('abre o arquivo importado', /itens\.http/.test(await page.locator('div[data-tool="http"]').innerText()))

  // OpenAPI em YAML
  await page
    .locator(H + 'header')
    .getByRole('button', { name: 'Importar' })
    .click()
  await d.getByLabel('Conteúdo para importar').fill(`openapi: 3.0.0
info: { title: Loja API }
servers: [{ url: https://loja.com/api }]
paths:
  /pedidos:
    get: { summary: Lista pedidos }
    post: { summary: Cria pedido }
  /pedidos/{id}:
    delete: { summary: Apaga pedido }
`)
  await page.waitForTimeout(300)
  ok('reconhece o OpenAPI', /OpenAPI · 3 requisições/.test(await d.innerText()))
  await d.getByRole('button', { name: /Criar loja-api\.http/ }).click()
  await page.waitForTimeout(900)
  const api = fs.readFileSync(path.join(lib.areas.http, 'loja-api.http'), 'utf8')
  ok('uma requisição por operação', /### Apaga pedido\nDELETE \{\{baseUrl\}\}\/pedidos\/\{\{id\}\}/.test(api))
  await page.screenshot({ path: OUT + '/2-openapi.png' })

  // a paleta acha pelo texto de dentro do arquivo
  await page.waitForTimeout(16_000)
  await page.keyboard.press('Control+k')
  await page.waitForTimeout(800)
  await page.locator('[aria-label="Paleta de comandos"] input').fill('apaga pedido')
  await page.waitForTimeout(500)
  const pal = await page.locator('[aria-label="Paleta de comandos"]').innerText()
  ok(
    'paleta busca no conteúdo dos arquivos',
    /No conteúdo/.test(pal) && /Apaga pedido/.test(pal),
    pal.slice(0, 200),
  )
  await page.screenshot({ path: OUT + '/3-paleta.png' })
  await page.keyboard.press('Escape')

  ok('sem erros na página', errors.length === 0, JSON.stringify(errors))
  await app.close()
  if (failed) process.exit(1)
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
