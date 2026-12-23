const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('plano')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-plano-'))
const launch = async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  return { app, page, nav: page.locator('nav[aria-label="Navegação"]') }
}
const local = (delta = 0) => {
  const d = new Date()
  d.setDate(d.getDate() + delta)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
;(async () => {
  let { app, page, nav } = await launch()
  const errors = []
  const watch = (p) => p.on('pageerror', (e) => errors.push(String(e)))
  watch(page)
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.waitForTimeout(500)
  const project = await page.evaluate(() =>
    window.api.hours.saveProject({ name: 'Portal', client: 'Cliente', billing: 'hourly', hourlyRate: 150 }),
  )
  await nav.locator('button[data-tool="plan"]').click()
  const add = page.getByRole('textbox', { name: 'Nova atividade' })
  await add.waitFor()

  // Frente ligada a um projeto das Horas
  await page.getByRole('button', { name: 'Semana', exact: true }).click()
  await page.getByRole('button', { name: 'Nova frente' }).click()
  await page.getByLabel('Nome', { exact: true }).fill('Portal do cliente')
  await page.getByLabel(/Projeto nas Horas/).selectOption({ label: 'Portal' })
  await page.getByRole('button', { name: 'Salvar' }).click()
  const outcome = page.getByLabel('O que entregar em Portal do cliente')
  await outcome.fill('Login pronto para a reunião')
  await outcome.press('Enter')
  ok('cria frente e o que a semana entrega', (await outcome.inputValue()) === 'Login pronto para a reunião')

  // Campo único, no dia
  await page.getByRole('button', { name: 'Dia', exact: true }).click()
  await add.fill('Tela de login 1h30 #portal')
  ok('mostra o que entendeu', await page.locator('form').getByText('1h30').isVisible())
  await page.screenshot({ path: OUT + '/1-campo.png' })
  await add.press('Enter')
  for (const t of [
    'Revisar o contrato 45min à tarde #portal',
    'Ler sobre passkeys',
    'Preparar a reunião 30min amanhã',
  ]) {
    await add.fill(t)
    await add.press('Enter')
  }
  const part = (name) => page.getByRole('region', { name, exact: true })
  ok('cada uma na sua parte do dia', (await part('Manhã').getByText('Tela de login').count()) === 1 && (await part('Tarde').getByText('Revisar o contrato').count()) === 1) // prettier-ignore
  ok('a de amanhã não entra em hoje', (await part('Manhã').getByText('Preparar a reunião').count()) === 0)
  ok('soma do dia', await page.getByText('0 de 3 feitas. Faltam 2h15.').isVisible())

  // Arrastar entre partes, e menu
  await part('Manhã').getByText('Ler sobre passkeys').dragTo(part('Se sobrar tempo'))
  ok(
    'arrasta entre partes do dia',
    (await part('Se sobrar tempo').getByText('Ler sobre passkeys').count()) === 1,
  )
  await part('Se sobrar tempo').getByText('Ler sobre passkeys').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Tirar do dia' }).click()
  await page.waitForTimeout(150)
  ok('tira do dia pelo menu', (await part('Se sobrar tempo').getByText('Ler sobre passkeys').count()) === 0)

  // Foco
  await part('Tarde').getByRole('button', { name: 'Focar' }).click()
  await part('Tarde').getByRole('button', { name: 'Focando' }).waitFor()
  ok('Focar começa o timer na atividade', await page.getByRole('button', { name: /Focando em Revisar o contrato/ }).isVisible()) // prettier-ignore

  // Concluir
  await part('Manhã')
    .getByRole('checkbox', { name: /Tela de login/ })
    .click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/2-dia.png' })

  // Semana: arrastar de "Para encaixar" para um dia
  await page.getByRole('button', { name: 'Semana', exact: true }).click()
  const loose = page.getByRole('region', { name: 'Para encaixar' })
  await loose.getByText('Ler sobre passkeys').waitFor()
  const cols = page.locator('section[aria-label^="seg"], section[aria-label^="ter,"], section[aria-label^="qua"], section[aria-label^="qui"], section[aria-label^="sex"], section[aria-label^="sáb"]') // prettier-ignore
  ok('seis colunas (fim de semana junto)', (await cols.count()) === 6)
  await loose.getByText('Ler sobre passkeys').dragTo(cols.nth(4))
  ok('arrasta para sexta', (await cols.nth(4).getByText('Ler sobre passkeys').count()) === 1)
  ok('progresso da frente', await page.getByText('1 de 2', { exact: true }).isVisible())
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/3-semana.png' })

  // Editar
  await cols.nth(4).getByText('Ler sobre passkeys').click()
  await page.getByLabel('Quanto deve levar').fill('45')
  await page.screenshot({ path: OUT + '/4-editar.png' })
  await page.getByRole('button', { name: 'Salvar' }).click()
  ok('"45" é minuto', (await cols.nth(4).getByText('45 min', { exact: true }).count()) === 1)

  // Fechar o dia
  await page.getByRole('button', { name: 'Dia', exact: true }).click()
  await page.getByRole('button', { name: 'Fechar o dia' }).click()
  const dialog = page.getByRole('dialog', { name: 'Fechar o dia' })
  await dialog.locator('select').first().and(dialog.locator(':enabled')).waitFor()
  ok('tempo sugerido', (await dialog.getByLabel('Tempo de "Tela de login"').inputValue()) === '1h30')
  await dialog.getByLabel('Tempo de "Tela de login"').fill('2h')
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/5-fechar.png' })
  await dialog.getByRole('button', { name: 'Encaixar' }).click()
  await dialog.getByRole('button', { name: /Lançar 1 nas Horas/ }).click()
  await dialog.waitFor({ state: 'detached' })
  await page.waitForTimeout(150)
  const entries = await page.evaluate(
    ([id, month]) => window.api.hours.month(id, month),
    [project.id, local().slice(0, 7)],
  )
  ok('virou lançamento nas Horas', entries.length === 1 && entries[0].title === 'Tela de login' && entries[0].minutes === 120 && entries[0].date === local(), JSON.stringify(entries.map((e) => [e.title, e.minutes, e.date]))) // prettier-ignore
  ok('o que sobrou saiu do dia', (await part('Tarde').getByText('Revisar o contrato').count()) === 0) // prettier-ignore
  await page.getByRole('button', { name: 'Fechar o dia' }).click()
  ok('não lança duas vezes', await dialog.getByText('Nenhuma atividade feita para lançar.').isVisible())
  await page.keyboard.press('Escape')

  // Início mostra o que é para agora
  await nav.locator('button[data-tool="home"]').click()
  const main = page.locator('main')
  ok('Início: sem o que é de amanhã', (await main.getByText('Preparar a reunião').count()) === 0)
  ok(
    'Início: com o que está sem dia',
    /para encaixar/.test(await main.innerText()) || (await main.getByText('Revisar o contrato').count()) >= 1,
  )

  // Fica salvo; tarefa atrasada aparece
  await page.waitForTimeout(600)
  await app.close()
  const file = fs.readdirSync(home, { recursive: true }).map(String).find((f) => /tasks\.json$/.test(f)) // prettier-ignore
  const full = path.join(home, file)
  fs.writeFileSync(full, fs.readFileSync(full, 'utf8').replaceAll(local(1), local(-3)))
  ;({ app, page, nav } = await launch())
  watch(page)
  await nav.locator('button[data-tool="plan"]').click()
  const late = page.getByRole('region', { name: 'Ficou de outros dias' })
  await late.getByText('Preparar a reunião').waitFor()
  await page.screenshot({ path: OUT + '/6-atrasada.png' })
  await late.getByRole('button', { name: 'Trazer para hoje' }).click()
  ok('atrasada volta para hoje', (await page.getByRole('region', { name: 'Manhã' }).getByText('Preparar a reunião').count()) === 1) // prettier-ignore
  await page.getByRole('button', { name: 'Semana', exact: true }).click()
  ok('fica salvo ao reabrir', (await page.getByLabel('O que entregar em Portal do cliente').inputValue()) === 'Login pronto para a reunião') // prettier-ignore

  await page.evaluate(() => (document.documentElement.dataset.theme = 'papel'))
  await page.setViewportSize({ width: 1000, height: 640 })
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/7-pequena.png' })
  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
