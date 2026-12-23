const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const SHOTS = out('smoke')
;(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: { ...testEnv(home), OPENROUTER_API_KEY: '' },
  })
  const pdf = path.join(home, 'r.pdf')
  await app.evaluate(({ dialog, shell }, t) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: t })
    shell.openPath = async () => ''
  }, pdf)
  const page = await app.firstWindow()
  const errs = []
  const ok = (k, v) => console.log((v ? 'OK  ' : 'FALHOU ') + k)
  page.on('pageerror', (e) => errs.push(String(e)))
  await page.setViewportSize({ width: 1440, height: 900 }).catch(() => {})
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const nav = (l) =>
    page
      .locator('nav[aria-label="Navegação"] button', { hasText: new RegExp('^' + l) })
      .first()
      .click()
  const vis = (sel) => page.locator(sel + ':visible').first()
  // Horas: criar projeto, lançar pela linha rápida, menu ⋯ → Ajustes do projeto → Por hora
  await nav('Horas')
  await page.waitForTimeout(400)
  await vis('button:has-text("Novo projeto")').click()
  await page.locator('dialog input').fill('Acme Rio')
  await page.getByRole('button', { name: 'Criar' }).click()
  await page.waitForTimeout(500)
  await vis('button:has-text("Novo lançamento")').click()
  await page.waitForTimeout(200)
  ok(
    'Novo lançamento foca a linha rápida',
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'O que foi feito'),
  )
  await page.keyboard.type('Ajustes no redesign')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(400)
  ok('lançamento entrou', await vis('td:has-text("Ajustes no redesign")').isVisible())
  await vis('button[aria-label="Mais ações"]').click()
  await page.getByRole('menuitem', { name: 'Ajustes do projeto' }).click()
  await page.waitForTimeout(300)
  await page.locator('dialog [role=group] button', { hasText: 'Por hora' }).click()
  await page.waitForTimeout(300)
  await page.locator('dialog').getByRole('button', { name: 'Fechar' }).click()
  await page.waitForTimeout(300)
  ok('cobrança por hora mostra coluna Horas', await vis('th:has-text("Horas")').isVisible())
  await vis('button[aria-label="Exportar PDF"]').click()
  await page.waitForTimeout(400)
  await page.getByRole('button', { name: 'Exportar PDF', exact: true }).last().click()
  await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 30000 })
  ok('PDF gerado', fs.existsSync(pdf) && fs.statSync(pdf).size > 1000)
  // Início: "Lançar hoje" leva às Horas com foco na linha
  await nav('Início')
  await page.waitForTimeout(800)
  await page.screenshot({ path: SHOTS + '/smoke-inicio.png' })
  const week = page.locator('main section[aria-label="Horas da semana"]')
  ok('Início mostra o mês', / com 1 dia/.test(await week.innerText()), await week.innerText())
  await week
    .locator('button', { hasText: /^hoje|^seg/ })
    .last()
    .click()
  await page.waitForTimeout(500)
  ok(
    'clicar no dia abre Horas e foca',
    await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'O que foi feito'),
  )
  // Assistente → ⋯ → Ajustes do assistente rola até a seção
  await nav('Assistente')
  await page.waitForTimeout(300)
  await vis('button[aria-label="Mais ações"]').click()
  await page.getByRole('menuitem', { name: 'Ajustes do assistente' }).click()
  await page.waitForTimeout(900)
  const top = await page.evaluate(
    () => document.getElementById('ajustes-assistente')?.getBoundingClientRect().top ?? -1,
  )
  ok('Ajustes abre na seção do assistente (topo ' + Math.round(top) + ')', top >= 0 && top < 200)
  // Tema pela tela de Ajustes, persiste e muda a janela
  await vis('[role=radio]:has-text("Meia-noite")').click()
  await page.waitForTimeout(400)
  ok(
    'tema meia-noite aplicado',
    (await page.evaluate(() => document.documentElement.dataset.theme)) === 'meia-noite',
  )
  await page.screenshot({ path: SHOTS + '/smoke-ajustes.png' })
  // Código: Formatar e menu
  await nav('Código')
  await page.waitForTimeout(300)
  await vis('.cm-content[aria-label="Editor de código"]').fill('{"a":1,"b":[1,2]}')
  await vis('button:has-text("Formatar")').click()
  await page.waitForTimeout(200)
  ok('Formatar', (await vis('.cm-content[aria-label="Editor de código"]').innerText()).includes('\n  "a": 1'))
  await vis('button[aria-label="Mais ações"]').click()
  await page.getByRole('menuitem', { name: 'Minificar' }).click()
  ok(
    'Minificar pelo ⋯',
    (await vis('.cm-content[aria-label="Editor de código"]').innerText()).trim() === '{"a":1,"b":[1,2]}',
  )
  // Notas: Nova nota
  await nav('Notas')
  await page.waitForTimeout(400)
  await vis('button:has-text("Nova nota")').click()
  await page.waitForTimeout(600)
  ok('Nova nota abre o editor', await vis('input[aria-label="Nome da nota"]').isVisible())
  // Diagramas: menu Exportar abre
  await nav('Diagramas')
  await page.waitForTimeout(400)
  await vis('button:has-text("Exportar")').click()
  await page.waitForTimeout(200)
  ok('menu Exportar dos diagramas', await page.getByRole('menuitem', { name: 'Copiar SQL' }).isVisible())
  await page.keyboard.press('Escape')
  // Atalho Ctrl+,
  await page.keyboard.press('Control+,')
  await page.waitForTimeout(300)
  ok('Ctrl+, abre Ajustes', await vis('h1:has-text("Ajustes")').isVisible())
  // reabrir: tema lembrado
  await app.close()
  const app2 = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  const p2 = await app2.firstWindow()
  await p2.waitForTimeout(1200)
  ok(
    'tema lembrado ao reabrir',
    (await p2.evaluate(() => document.documentElement.dataset.theme)) === 'meia-noite',
  )
  console.log('errors', errs)
  await app2.close()
})().catch((e) => {
  console.error('FAIL', e)
  process.exit(1)
})
