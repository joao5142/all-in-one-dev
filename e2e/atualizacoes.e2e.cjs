const { _electron, ARGS, ELECTRON, testEnv } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
;(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  // Guarda os endereços que o app tentaria abrir no navegador, sem abrir nada.
  await app.evaluate(({ shell }) => {
    globalThis.__opened = []
    shell.openExternal = async (url) => void globalThis.__opened.push(url)
  })
  const page = await app.firstWindow()
  const errs = []
  const ok = (k, v) => console.log((v ? 'OK  ' : 'FALHOU ') + k)
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.keyboard.press('Control+,')
  await page.waitForTimeout(400)

  // Rodando do código: mostra a versão e explica por que não se atualiza, sem botão de procurar.
  const section = page.locator('#ajustes-atualizacoes')
  await section.scrollIntoViewIfNeeded()
  ok('seção Atualizações nos Ajustes', await section.isVisible())
  const version = await app.evaluate(({ app }) => app.getVersion())
  ok('mostra a versão instalada', await section.getByText(version, { exact: true }).isVisible())
  ok('explica que rodando do código não atualiza', await section.getByText(/git pull/).isVisible())
  ok('sem "Procurar agora" onde não atualiza', (await section.getByRole('button').count()) === 0)
  const info = await page.evaluate(() => window.api.updates.check())
  ok('"procurar" não faz nada onde não atualiza', info.state.status === 'unsupported')

  // Notas da versão: só abre a página do repositório, e só com número de versão.
  await page.evaluate(async () => {
    for (const v of ['https://evil.example', '1.2.3/../../x', '1.2', '1.2.3'])
      await window.api.updates.openNotes(v)
  })
  const opened = await app.evaluate(() => globalThis.__opened)
  ok(
    'notas: abre só github.com/joao5142/all-in-one-dev para "1.2.3" (' + opened.join(', ') + ')',
    opened.length === 1 && opened[0] === 'https://github.com/joao5142/all-in-one-dev/releases/tag/v1.2.3',
  )

  // Versão nova pronta (simulada pelo processo principal): aviso com "Reiniciar" e botão nos Ajustes.
  await app.evaluate(({ BrowserWindow }, v) => {
    BrowserWindow.getAllWindows()[0].webContents.send('updates:changed', {
      current: v,
      auto: true,
      state: { status: 'ready', version: '9.9.9' },
    })
  }, version)
  await page.waitForTimeout(300)
  ok(
    'aviso "pronta, reinicie"',
    await page.getByText('Versão 9.9.9 pronta. Reinicie para atualizar.').isVisible(),
  )
  ok(
    'aviso tem o botão Reiniciar',
    await page.getByRole('button', { name: 'Reiniciar', exact: true }).isVisible(),
  )
  ok(
    'Ajustes mostram "Reiniciar e atualizar"',
    await section.getByRole('button', { name: 'Reiniciar e atualizar' }).isVisible(),
  )
  ok('Ajustes mostram "O que mudou"', await section.getByRole('button', { name: 'O que mudou' }).isVisible())
  // O main não tem nada baixado: pedir para instalar não fecha o app.
  await page.evaluate(() => window.api.updates.install())
  await page.waitForTimeout(500)
  ok('instalar sem download não fecha o app', !page.isClosed())

  ok('sem erros na página', errs.length === 0)
  if (errs.length) console.log('errors', errs)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e)
  process.exit(1)
})
