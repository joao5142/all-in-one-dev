const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('paineis')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const launch = () => _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()
;(async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  fs.mkdirSync(path.join(root, 'Wiki/cofre'), { recursive: true })
  fs.writeFileSync(
    path.join(root, 'Wiki/cofre/Hexagonal.md'),
    '# Hexagonal\n\n## Portas\n\ntexto\n\n## Adaptadores\n\n- [ ] item\n',
  )

  // Foco: tarefas
  await nav(page, 'Foco')
  await page.waitForTimeout(400)
  const input = page.locator('[data-tool="focus"] input[aria-label="Nova tarefa"]')
  for (const t of ['Web Sockets #estudos', 'Microfrontends #estudos']) {
    await input.fill(t)
    await input.press('Enter')
  }
  const row = page.locator('[data-tool="focus"] li', { hasText: 'Web Sockets' })
  ok('linha com cursor de mão', (await row.evaluate((el) => getComputedStyle(el).cursor)) === 'pointer')
  await row.locator('span', { hasText: 'Web Sockets' }).click()
  await page.waitForTimeout(200)
  await page.evaluate(() => JSON.parse(localStorage.getItem('x') ?? 'null'))
  ok(
    'clicar no texto conclui',
    (await page.locator('[data-tool="focus"] button[aria-pressed="true"]:has-text("abertas")').count()) ===
      1 && (await page.locator('[data-tool="focus"] li', { hasText: 'Web Sockets' }).count()) === 0,
  )
  await page.locator('[data-tool="focus"] button:has-text("todas")').click()
  const r2 = page.locator('[data-tool="focus"] li', { hasText: 'Web Sockets' })
  ok('tarefa está feita', await r2.locator('input[type=checkbox]').isChecked())
  const bb = await r2.boundingBox()
  await r2.click({ position: { x: Math.round(bb.width * 0.55), y: Math.round(bb.height / 2) } }) // espaço vazio da linha
  await page.waitForTimeout(200)
  ok('clicar no espaço vazio reabre', !(await r2.locator('input[type=checkbox]').isChecked()))
  await r2.locator('input[type=checkbox]').click()
  await page.waitForTimeout(200)
  ok('clicar na caixa marca uma vez só', await r2.locator('input[type=checkbox]').isChecked())
  await r2.locator('input[type=checkbox]').click()
  await page.waitForTimeout(200)
  await page.locator('[data-tool="focus"] button:has-text("abertas")').click()
  // Focar não deve concluir
  const r3 = page.locator('[data-tool="focus"] li', { hasText: 'Microfrontends' })
  await r3.hover()
  await r3.locator('button:has-text("Focar")').click()
  await page.waitForTimeout(200)
  ok('"Focar" não conclui', !(await r3.locator('input[type=checkbox]').isChecked()))
  await page.screenshot({ path: OUT + '/7-foco-tarefas.png' })
  await page.getByRole('button', { name: /Esconder as tarefas/ }).click()
  await page.waitForTimeout(200)
  ok(
    'Foco: esconde as tarefas',
    (await page.locator('[data-tool="focus"] input[aria-label="Nova tarefa"]').count()) === 0,
  )
  await page.screenshot({ path: OUT + '/8-foco-sem-tarefas.png' })
  await page.keyboard.press('Control+Shift+B')
  await page.waitForTimeout(200)
  ok(
    'Foco: Ctrl+Shift+B mostra de novo',
    (await page.locator('[data-tool="focus"] input[aria-label="Nova tarefa"]').count()) === 1,
  )
  await page.keyboard.press('Control+Shift+B')
  await page.waitForTimeout(200)

  // Início: puxa para hoje uma tarefa do Foco e conclui
  await nav(page, 'Início')
  const home1 = page.locator('div[data-tool="home"]')
  await home1.getByRole('button', { name: /Microfrontends/ }).click()
  await home1.getByRole('heading', { name: /Microfrontends/ }).waitFor()
  await home1.getByRole('button', { name: 'Concluir' }).click()
  await home1.getByText('Tudo feito por hoje').waitFor()
  ok('Início: a tarefa do Foco entra no dia e conclui', true)

  // Wiki
  await nav(page, 'Wiki')
  await page.waitForTimeout(500)
  await page.locator('button:visible:has-text("cofre")').first().click()
  await page.locator('button:visible:has-text("Hexagonal")').first().click()
  await page.waitForTimeout(600)
  ok('Wiki: painel "Nesta nota" visível', (await page.locator('text=Nesta nota').count()) === 1)
  await page.getByRole('button', { name: /Esconder o índice/ }).click()
  await page.waitForTimeout(200)
  ok('Wiki: esconde o índice', (await page.locator('text=Nesta nota').count()) === 0)
  await page.keyboard.press('Control+b')
  await page.waitForTimeout(200)
  ok('Wiki: Ctrl+B esconde as pastas', (await page.locator('#wiki-search').count()) === 0)
  await page.screenshot({ path: OUT + '/9-wiki-sem-paineis.png' })
  await page.waitForTimeout(700)
  await app.close()

  app = await launch()
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.waitForTimeout(1500)
  await nav(page, 'Wiki')
  await page.waitForTimeout(600)
  ok(
    'reabrindo: Wiki continua sem os painéis',
    (await page.locator('#wiki-search').count()) === 0 &&
      (await page.locator('text=Nesta nota').count()) === 0,
  )
  await page.getByRole('button', { name: /Mostrar o índice/ }).click()
  await page.getByRole('button', { name: /Mostrar as pastas/ }).click()
  await page.waitForTimeout(400)
  ok(
    'Wiki: mostra de novo',
    (await page.locator('#wiki-search').count()) === 1 &&
      (await page.locator('text=Nesta nota').count()) === 1,
  )
  await page.screenshot({ path: OUT + '/10-wiki-com-paineis.png' })
  console.log('erros:', JSON.stringify(errors))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
