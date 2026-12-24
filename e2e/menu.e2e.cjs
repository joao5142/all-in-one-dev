const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('menu')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-menu-'))
const launch = async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  return { app, page, nav: page.locator('nav[aria-label="Navegação"]') }
}
;(async () => {
  let { app, page, nav } = await launch()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const item = (id) => nav.locator(`button[data-tool="${id}"]`)
  await item('xml').waitFor()
  ok('começa com tudo', (await nav.locator('button[data-tool]').count()) === 18)

  // Botão direito
  await item('xml').click({ button: 'right' })
  await page.screenshot({ path: OUT + '/1-botao-direito.png' })
  await page.getByRole('menuitem', { name: 'Esconder XML' }).click()
  ok('esconde pelo botão direito', (await item('xml').count()) === 0)
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/2-escondeu.png' })
  await page.getByRole('button', { name: 'Desfazer' }).click()
  ok('Desfazer traz de volta', (await item('xml').count()) === 1)
  await item('settings').click({ button: 'right' })
  ok('Ajustes não tem como esconder', (await page.getByRole('menuitem').count()) === 0)

  // Ajustes
  await item('xml').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Organizar o menu...' }).click()
  const toggle = (name) => page.getByRole('switch', { name: `${name} no menu`, exact: true })
  await toggle('XML').waitFor()
  await page.waitForTimeout(600)
  for (const name of ['Wiki', 'Docs', 'Propostas', 'XML', 'Diagramas', 'Foco']) await toggle(name).click()
  ok('conta o que ficou', await page.getByText('10 de 16 no menu').isVisible())
  ok('grupo vazio perde o título', (await nav.getByText('Empresa', { exact: true }).count()) === 0)
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/3-ajustes.png' })

  // Ordem e grupos em Ajustes: a lateral muda junto (janela alta: origem e destino visíveis)
  await page.setViewportSize({ width: 1360, height: 1300 })
  const settings = page.locator('div[data-tool="settings"]')
  const order = () => nav.locator('[role="group"] button[data-tool]').evaluateAll((l) => l.map((b) => b.dataset.tool).join()) // prettier-ignore
  const handle = (name) => settings.getByRole('button', { name: new RegExp(`^Mover ${name}:`) })
  const start = await order()
  await handle('Horas').press('ArrowUp')
  ok('setas mudam a ordem', (await order()).startsWith('hours,plan'), await order())
  await page.keyboard.press('ArrowDown')
  ok('o foco acompanha o item', (await order()) === start)
  await settings.getByRole('button', { name: 'Novo grupo' }).click()
  await page.waitForTimeout(100)
  await page.keyboard.type('Clientes')
  await page.keyboard.press('Enter')
  const group = (name) => settings.getByRole('region', { name, exact: true })
  await handle('SQL').dragTo(group('Clientes').getByText('Arraste telas para cá'))
  await handle('Horas').dragTo(group('Clientes').getByRole('switch', { name: 'SQL no menu' }), { targetPosition: { x: 40, y: 4 } }) // prettier-ignore
  ok('grupo novo recebe telas, na ordem', (await order()).endsWith('hours,sql'), await order())
  await page.screenshot({ path: OUT + '/3b-grupos.png' })
  await settings.getByRole('button', { name: 'Mover o grupo Clientes' }).dragTo(group('Dia a dia').getByLabel('Nome do grupo')) // prettier-ignore
  ok('grupo sobe', (await order()).startsWith('hours,sql'), await order())

  // Arrastar na lateral, com Desfazer
  const before = await order()
  await item('http').dragTo(item('hours'), { targetPosition: { x: 60, y: 30 } })
  ok('arrasta na lateral', (await order()).startsWith('hours,http,sql'), await order())
  await page.getByRole('button', { name: 'Desfazer' }).last().click()
  ok('desfaz', (await order()) === before)

  // Recolher
  const title = (name) => nav.getByRole('group', { name, exact: true }).locator('button[aria-expanded]')
  await item('sql').click()
  await title('Clientes').click()
  ok('recolhido mostra a tela aberta', /Clientes\s*\/\s*SQL/.test(await title('Clientes').innerText()) && (await item('sql').count()) === 0) // prettier-ignore
  await item('http').dragTo(title('Clientes'))
  await title('Clientes').click()
  ok('solto no recolhido vai para o fim', (await order()).startsWith('hours,sql,http'), await order())
  await title('Clientes').click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/3c-recolhido.png' })

  await page.setViewportSize({ width: 1360, height: 860 })

  // Escondido continua abrindo
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Buscar' }).fill('xml')
  const option = page.getByRole('option', { name: /^XML Fora do menu/ })
  await option.waitFor()
  await page.screenshot({ path: OUT + '/4-ctrl-k.png' })
  await option.click()
  await page.getByRole('heading', { name: 'XML', exact: true, level: 1 }).waitFor({ timeout: 10000 })
  ok('o Ctrl K abre a tela escondida', true)

  // Foco escondido não volta, nem rodando nem pausado, e a linha dos escondidos não mostra o tempo
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Buscar' }).fill('foco de 15')
  await page.keyboard.press('Enter')
  const hiddenLine = nav.getByRole('button', { name: /^6 escondidos/ })
  await page
    .locator('div[data-tool="focus"]')
    .getByText(/^1[45]:\d\d$/)
    .first()
    .waitFor()
  const line = await hiddenLine.innerText()
  ok('a linha dos escondidos não mostra o tempo', line.trim() === '6 escondidos', line)
  ok('com o tempo rodando, o Foco continua escondido', (await item('focus').count()) === 0)
  await page.screenshot({ path: OUT + '/4b-foco-escondido.png' })

  // Fica salvo
  await page.waitForTimeout(600)
  await app.close()
  ;({ app, page, nav } = await launch())
  await nav.getByRole('button', { name: /^6 escondidos/ }).waitFor()
  ok(
    'fica salvo ao reabrir, com a sessão do Foco em andamento',
    (await nav.locator('button[data-tool="xml"], button[data-tool="focus"]').count()) === 0,
  )
  await nav.getByRole('button', { name: /^6 escondidos/ }).click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/5-escondidos.png' })
  await nav.getByRole('button', { name: 'Mostrar XML no menu' }).click()
  ok('mostra de volta pela lateral', (await nav.locator('button[data-tool="xml"]').count()) === 1)

  ok('grupos e o recolhido ficam salvos', (await nav.getByRole('group', { name: 'Clientes' }).locator('button[aria-expanded="false"]').count()) === 1) // prettier-ignore
  await nav.locator('button[data-tool="settings"]').click()
  const settings2 = page.locator('div[data-tool="settings"]')
  await settings2.getByRole('button', { name: 'Apagar o grupo Clientes' }).click()
  ok('apagar o grupo não apaga as telas', (await settings2.getByRole('switch', { name: / no menu$/ }).count()) === 16) // prettier-ignore
  await settings2.getByRole('button', { name: 'Ordem padrão' }).click()
  await page.waitForTimeout(150)
  ok('volta à ordem padrão', (await nav.getByRole('group').first().getAttribute('aria-label')) === 'Dia a dia') // prettier-ignore

  // Janela baixa: a lista rola e Ajustes continua à vista
  await page.setViewportSize({ width: 1000, height: 480 })
  const box = await nav.locator('button[data-tool="settings"]').boundingBox()
  ok('janela baixa: Ajustes à vista', box.y + box.height <= 480, JSON.stringify(box))
  await page.screenshot({ path: OUT + '/6-janela-baixa.png' })
  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
