const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const launch = () => _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
const zoom = (app) =>
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())
;(async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  // valor antigo fora da lista
  await page.evaluate(() =>
    window.api.kv.set(
      'appearance',
      JSON.stringify({ state: { theme: 'grafite', followSystem: false, textScale: 0.88 }, version: 1 }),
    ),
  )
  await app.close()
  app = await launch()
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.waitForTimeout(1500)
  ok('88% salvo antes vira 90%', Math.abs((await zoom(app)) - 0.9) < 0.01, String(await zoom(app)))
  await page.keyboard.press('Control+,')
  await page.waitForTimeout(500)
  ok(
    'Ajustes marca 90%',
    (await page.locator('[aria-labelledby="text-size-label"] [aria-checked="true"]').textContent()) === '90%',
  )
  await page.locator('[aria-labelledby="text-size-label"] [role="radio"]:has-text("130%")').click()
  const samples = []
  for (let i = 0; i < 10; i++) {
    samples.push(await zoom(app))
    await page.waitForTimeout(100)
  }
  ok(
    '130% aplica e fica parado (sem tremer)',
    samples.every((z) => Math.abs(z - 1.3) < 0.01),
    samples.join(','),
  )
  await page.screenshot({ path: require('node:path').join(out('zoom'), '5-tamanhos-130.png') })
  await page.getByRole('button', { name: 'Diminuir texto' }).click()
  await page.waitForTimeout(200)
  ok('A− vai para 120%', Math.abs((await zoom(app)) - 1.2) < 0.01)
  await page.getByRole('button', { name: 'Diminuir texto' }).click()
  await page.waitForTimeout(200)
  await page.getByRole('button', { name: 'Diminuir texto' }).click()
  await page.waitForTimeout(200)
  await page.locator('[aria-labelledby="text-size-label"] [role="radio"]:has-text("100%")').click()
  await page.waitForTimeout(300)
  ok('100% volta ao normal', Math.abs((await zoom(app)) - 1) < 0.01)
  await page.screenshot({ path: require('node:path').join(out('zoom'), '6-tamanhos-100.png') })
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
