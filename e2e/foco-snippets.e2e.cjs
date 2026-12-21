// Snippets na aba do Código, e o Ctrl+Shift+F do Foco só valendo com a tela Foco aberta.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('foco-snippets')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()
;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()

  // Foco: sem aba de snippets
  await nav(page, 'Foco')
  await page.waitForTimeout(400)
  const focusTabs = await page.locator('[data-tool="focus"] [role="tab"]').allTextContents()
  ok('Foco: abas Timer e Floresta', focusTabs.join(',') === 'Timer,Floresta', focusTabs.join(','))

  // Código: aba Snippets com os embutidos, e copiar funciona
  await nav(page, 'Código')
  await page.waitForTimeout(400)
  await page.locator('[data-tool="code"] [role="tab"]', { hasText: 'Snippets' }).click()
  await page.waitForTimeout(300)
  const search = page.locator('[data-tool="code"] input[aria-label="Buscar snippets"]')
  ok('Código: aba Snippets aberta', (await search.count()) === 1)
  await search.fill('reset --soft')
  await page.waitForTimeout(200)
  ok(
    'Código: acha o snippet embutido',
    (await page.locator('[data-tool="code"]', { hasText: 'Desfazer último commit' }).count()) === 1,
  )
  await page.screenshot({ path: OUT + '/01-codigo-snippets.png' })

  // Ctrl+Shift+F fora da tela Foco não mexe no timer
  await page.keyboard.press('Control+Shift+F')
  await page.waitForTimeout(300)
  await nav(page, 'Foco')
  await page.waitForTimeout(400)
  const btn = (name) => page.locator('[data-tool="focus"] button', { hasText: name })
  ok('fora do Foco: atalho não começa', (await btn('Começar foco').count()) === 1)

  // Na tela Foco: começa, pausa e continua
  await page.keyboard.press('Control+Shift+F')
  await page.waitForTimeout(300)
  ok('no Foco: atalho começa', (await btn('Pausar').count()) === 1)
  await page.keyboard.press('Control+Shift+F')
  await page.waitForTimeout(300)
  ok('no Foco: atalho pausa', (await btn('Continuar').count()) === 1)
  await page.keyboard.press('Control+Shift+F')
  await page.waitForTimeout(300)
  ok('no Foco: atalho continua', (await btn('Pausar').count()) === 1)
  await page.screenshot({ path: OUT + '/02-foco-rodando.png' })

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
