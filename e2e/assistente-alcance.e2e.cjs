const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('assistente-alcance')
let failed = 0
const ok = (name, cond, extra = '') => {
  if (!cond) failed++
  console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
}
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const launch = () => _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })

async function fake(app, page) {
  const status = await page.evaluate(() => window.api.assistant.status())
  await app.evaluate(({ ipcMain }, status) => {
    ipcMain.removeHandler('assistant:status')
    ipcMain.handle('assistant:status', () => ({ ...status, hasKey: true }))
    ipcMain.removeHandler('assistant:send')
    ipcMain.handle('assistant:send', async (e, chatId, turns) => {
      const last = turns[turns.length - 1].text
      const send = (event) => e.sender.send('assistant:event', { chatId, event })
      ;(async () => {
        if (/npm/.test(last)) {
          send({
            type: 'activity',
            activity: {
              id: 'a1',
              kind: 'scope',
              target: 'rodar npm test no api',
              detail: 'eu não rodo comandos',
              ok: true,
            },
          })
          send({
            type: 'text',
            delta: 'Não rodo comandos. Use a tela Projetos: o botão "test" do repositório api.',
          })
        } else if (/site/.test(last)) {
          send({ type: 'text', delta: 'Isso está fora do meu alcance: não tenho acesso à internet.' })
        } else send({ type: 'text', delta: 'Achei 2 notas sobre deploy.' })
        send({ type: 'done', usage: { inputTokens: 10, outputTokens: 10 } })
      })()
    })
  }, status)
}

;(async () => {
  const app = await launch()
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await fake(app, page)
  await page.reload()
  await page.waitForTimeout(1200)
  await fake(app, page)
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Assistente/ })
    .first()
    .click()
  await page.waitForTimeout(600)
  const A = 'div[data-tool="assistant"] '

  // botão do cabeçalho
  await page
    .locator(A + 'form + p')
    .getByRole('button', { name: 'O que ele faz' })
    .click()
  await page.waitForTimeout(300)
  const dlg = page.locator('dialog[open]')
  const t = await dlg.innerText()
  ok(
    'painel abre com os grupos',
    /Arquivos da biblioteca/.test(t) && /Horas/.test(t) && /Propostas/.test(t) && /Fora do alcance/.test(t),
  )
  ok(
    'grupos sem ajuste aparecem desligados com a dica',
    /Repositórios autorizados[\s\S]*desligado[\s\S]*Autorize um repositório/.test(t) &&
      /Adicione uma pasta na tela de Projetos/.test(t),
  )
  await page.screenshot({ path: OUT + '/1-painel.png' })
  await dlg.getByRole('button', { name: 'Quais dias deste mês ainda estão sem lançamento?' }).click()
  await page.waitForTimeout(200)
  ok(
    'exemplo vai para a caixa de texto',
    (await page.locator(A + 'textarea').inputValue()) ===
      'Quais dias deste mês ainda estão sem lançamento?' &&
      (await page.locator('dialog[open]').count()) === 0,
  )

  // pedido fora do alcance (modelo chamou a ferramenta)
  const box = page.locator(A + 'textarea')
  await box.fill('rode npm test no api')
  await box.press('Enter')
  await page.waitForTimeout(700)
  const card = page.locator(A).getByRole('button', { name: 'Ver o que ele faz', exact: true })
  ok('aparece o botão na resposta', (await card.count()) === 1)
  ok(
    'mostra o motivo',
    /Fora do alcance do assistente\s*eu não rodo comandos/.test(await page.locator(A).innerText()),
  )
  ok('não conta como fonte consultada', !/consultou/.test(await page.locator(A).innerText()))
  await page.screenshot({ path: OUT + '/2-fora.png' })
  await card.click()
  await page.waitForTimeout(300)
  ok(
    'painel abre com o pedido no topo',
    /Isso ele não faz\s*“rodar npm test no api”/.test(await page.locator('dialog[open]').innerText()),
  )
  await page.screenshot({ path: OUT + '/3-painel-pedido.png' })
  await page.locator('dialog[open] .overflow-y-auto').evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/4-painel-fim.png' })
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'papel'
  })
  await page.locator('dialog[open] .overflow-y-auto').evaluate((el) => {
    el.scrollTop = 0
  })
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/5-papel.png' })
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'grafite'
  })
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /Abrir Projetos →|Abrir Projetos/ })
    .last()
    .click()
  await page.waitForTimeout(400)
  ok(
    '"Abrir Projetos" leva para a tela de Projetos',
    (await page.locator('div[data-tool="projects"]').isVisible()) &&
      (await page.locator('dialog[open]').count()) === 0,
  )
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Assistente/ })
    .first()
    .click()
  await page.waitForTimeout(400)

  // modelo só disse no texto
  await box.fill('abra o site do cliente')
  await box.press('Enter')
  await page.waitForTimeout(700)
  ok(
    'texto "fora do meu alcance" também mostra o botão',
    (await page.locator(A).getByRole('button', { name: 'Ver o que ele faz', exact: true }).count()) === 2,
  )
  // resposta normal: sem botão
  await box.fill('notas de deploy')
  await box.press('Enter')
  await page.waitForTimeout(700)
  ok(
    'resposta normal não ganha o botão',
    (await page.locator(A).getByRole('button', { name: 'Ver o que ele faz', exact: true }).count()) === 2,
  )
  ok('sem erros de console', errors.length === 0, errors.slice(0, 3).join(' | '))
  await app.close()
  console.log(failed ? `\n${failed} FALHA(S)` : '\nTUDO OK')
})().catch((e) => {
  console.error('ERRO', e)
  process.exit(1)
})
