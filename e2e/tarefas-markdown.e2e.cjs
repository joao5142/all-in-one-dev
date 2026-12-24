const { _electron, ARGS, ELECTRON, testEnv } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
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
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  const md = '# Lista\n\n- [ ] primeira\n- [ ] segunda com [link](https://x.com)\n'
  fs.mkdirSync(path.join(root, 'Wiki/cofre'), { recursive: true })
  fs.writeFileSync(path.join(root, 'Wiki/cofre/Lista.md'), md)
  fs.writeFileSync(path.join(root, 'Docs/Lista.md'), '---\nstatus: Draft\n---\n' + md)

  // Wiki, Leitura
  await nav(page, 'Wiki')
  await page.waitForTimeout(500)
  await page.locator('button:visible:has-text("cofre")').first().click()
  await page.locator('button:visible:has-text("Lista")').first().click()
  await page.waitForTimeout(500)
  const li = page.locator('[data-tool="wiki"] .md-task', { hasText: 'segunda' })
  ok('Wiki: linha da tarefa com mão', (await li.evaluate((el) => getComputedStyle(el).cursor)) === 'pointer')
  await li.click({ position: { x: 30, y: 8 } })
  await page.waitForTimeout(1200)
  ok(
    'Wiki: clicar na linha grava [x]',
    fs.readFileSync(path.join(root, 'Wiki/cofre/Lista.md'), 'utf8').includes('- [x] segunda'),
  )
  await page.locator('[data-tool="wiki"] .md-task input').first().click()
  await page.waitForTimeout(1200)
  const w = fs.readFileSync(path.join(root, 'Wiki/cofre/Lista.md'), 'utf8')
  ok(
    'Wiki: clicar na caixa marca uma vez',
    w.includes('- [x] primeira') && w.includes('- [x] segunda'),
    JSON.stringify(w),
  )
  await page.locator('[data-tool="wiki"] .md-task', { hasText: 'primeira' }).click()
  await page.waitForTimeout(1200)
  ok(
    'Wiki: clicar de novo desmarca',
    fs.readFileSync(path.join(root, 'Wiki/cofre/Lista.md'), 'utf8').includes('- [ ] primeira'),
  )

  // Docs, Leitura
  await nav(page, 'Docs')
  await page.waitForTimeout(500)
  await page.locator('button:visible:has-text("Lista")').first().click()
  await page.locator('button[aria-pressed]:visible:has-text("Leitura")').click()
  await page.waitForTimeout(500)
  await page.locator('[data-tool="docs"] .md-task', { hasText: 'primeira' }).click()
  await page.waitForTimeout(1300)
  const d = fs.readFileSync(path.join(root, 'Docs/Lista.md'), 'utf8')
  ok(
    'Docs: clicar na linha grava [x] e mantém o cabeçalho',
    d.includes('- [x] primeira') && d.startsWith('---\nstatus: Draft'),
    JSON.stringify(d),
  )

  // Notas, no Formatado e na prévia
  fs.writeFileSync(path.join(root, 'Notas/Lista.md'), md)
  await nav(page, 'Notas')
  await page.waitForTimeout(600)
  await page.locator('[data-tool="notes"] button:visible:has-text("Lista")').first().click()
  await page.waitForTimeout(500)
  await page.locator('[data-tool="notes"] .cm-lp-task').nth(1).click()
  await page.waitForTimeout(1200)
  ok(
    'Notas: a caixa marca no arquivo',
    fs.readFileSync(path.join(root, 'Notas/Lista.md'), 'utf8').includes('- [x] segunda'),
  )
  // Com a prévia ao lado, clicar na linha também marca
  await page.locator('[data-tool="notes"]').getByRole('button', { name: 'Mais ações' }).click()
  await page.getByRole('menuitem', { name: 'Markdown com a prévia ao lado' }).click()
  await page.locator('[data-tool="notes"] .md-task', { hasText: 'primeira' }).click()
  await page.waitForTimeout(1200)
  ok(
    'Notas: a prévia marca no arquivo',
    fs.readFileSync(path.join(root, 'Notas/Lista.md'), 'utf8').includes('- [x] primeira'),
  )
  console.log('erros:', JSON.stringify(errors))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
