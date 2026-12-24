// Toda tela precisa caber na janela mínima (960 x 620), sem rolar para o lado nem espremer o conteúdo.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('janela')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-janela-'))

/** Na página: o que rola para o lado, e botões cortados por uma caixa sem rolagem. */
const problems = (id) => {
  const found = []
  if (document.documentElement.scrollWidth > innerWidth + 1) found.push('a página rola para o lado')
  const root = document.querySelector(`div[data-tool="${id}"]`)
  for (const el of root.querySelectorAll('button, input, select')) {
    if (!el.checkVisibility({ opacityProperty: true })) continue
    const r = el.getBoundingClientRect()
    if (r.width < 2) continue
    let right = innerWidth
    let scrolls = false
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const { overflowX } = getComputedStyle(p)
      if (/auto|scroll/.test(overflowX) && p.scrollWidth > p.clientWidth + 1) scrolls = true
      if (overflowX !== 'visible') right = Math.min(right, p.getBoundingClientRect().right)
    }
    if (!scrolls && r.right > right + 3) found.push(`cortado: ${(el.ariaLabel || el.innerText).slice(0, 40)}`)
  }
  return found
}

;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewportSize({ width: 960, height: 620 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const nav = page.locator('nav[aria-label="Navegação"]')
  await nav.locator('button[data-tool="xml"]').waitFor()
  await page.evaluate(async () => {
    await window.api.library.create('notas', '', 'Nota.md', 'file', '# Nota\n\nTexto da nota.')
    await window.api.library.create('http', '', 'pedidos.http', 'file', '### Lista\nGET http://localhost/x\n')
  })

  ok('menu só com ícones', (await nav.boundingBox()).width <= 60)
  ok('e com os nomes para leitores de tela', (await nav.getByRole('button', { name: 'Horas', exact: true }).count()) === 1) // prettier-ignore
  const tools = await nav.locator('button[data-tool]').evaluateAll((l) => l.map((b) => b.dataset.tool))
  for (const id of tools) {
    await nav.locator(`button[data-tool="${id}"]`).click()
    await page.locator(`div[data-tool="${id}"] h1`).first().waitFor({ timeout: 15000 })
    await page.waitForTimeout(350)
    const found = await page.evaluate(problems, id)
    ok(`${id} cabe`, found.length === 0, found.join(' | '))
    if (found.length) await page.screenshot({ path: `${OUT}/${id}.png` })
  }
  ok('passou por todas as telas', tools.length === 18, `${tools.length}`)

  // Com painéis dos dois lados, o conteúdo ainda tem espaço
  const width = (l) => l.evaluate((e) => Math.round(e.getBoundingClientRect().width))
  await nav.locator('button[data-tool="notes"]').click()
  await page.locator('div[data-tool="notes"]').getByRole('button', { name: /^Nota/ }).first().click()
  const note = await width(page.locator('div[data-tool="notes"] .cm-editor').first())
  ok('Notas: sobra espaço para escrever', note >= 240, `${note} px`)
  await nav.locator('button[data-tool="http"]').click()
  await page
    .locator('div[data-tool="http"]')
    .getByRole('button', { name: /pedidos/ })
    .first()
    .click()
  const request = await width(page.locator('div[data-tool="http"] .cm-editor').first())
  ok('HTTP: sobra espaço para a requisição', request >= 280, `${request} px`)

  await page.setViewportSize({ width: 1360, height: 860 })
  await page.waitForTimeout(200)
  ok('janela maior: o menu volta com os nomes', (await nav.boundingBox()).width === 216)
  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
