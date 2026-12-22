const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('assistente')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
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
      const lines = Array.from({ length: 40 }, (_, i) => `- Linha ${i + 1} da resposta para "${last}".`)
      if (/dezembro/.test(last))
        lines.unshift('Eu [PERSON_NAME] sua solicitação, mas preciso que você me [PERSON_NAME] um mês.')
      // o filtro do OpenRouter marcando de novo as próprias marcas, sem espaço (antes gerava barra de rolagem)
      if (/coopanest/.test(last))
        lines.unshift(
          '[R[R[REDACTED]DACT[REDACTED]D]DACT[R[REDACTED]DACT[REDACTED]D]D]o, me [P[R[REDACTED]DACT[REDACTED]D]RSO[R[REDACTED]DACT[REDACTED]D]_[R[REDACTED]DACT[REDACTED]D]AM[R[REDACTED]DACT[REDACTED]D]][P[R[REDACTED]DACT[REDACTED]D]RSO[R[REDACTED]DACT[REDACTED]D]_[R[REDACTED]DACT[REDACTED]D]AM[R[REDACTED]DACT[REDACTED]D]]o que você fez.',
        )
      const send = (event) => e.sender.send('assistant:event', { chatId, event })
      ;(async () => {
        for (const l of lines) {
          send({ type: 'text', delta: l + '\n' })
          await new Promise((r) => setTimeout(r, globalThis.__delay ?? 15))
        }
        send({ type: 'done', usage: { inputTokens: 10, outputTokens: 10 } })
      })()
    })
  }, status)
}

const metrics = (page) =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-tool="assistant"] .overflow-y-auto')].find((x) =>
      x.querySelector('.report-md, .self-end'),
    )
    return el
      ? { gap: Math.round(el.scrollHeight - el.scrollTop - el.clientHeight), h: el.scrollHeight }
      : null
  })

;(async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await fake(app, page)
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Assistente/ })
    .first()
    .click()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForTimeout(600)
  // recarrega o status para pegar hasKey
  await page.reload()
  await page.waitForTimeout(1200)
  await fake(app, page).catch(() => {})
  const box = page.locator('[data-tool="assistant"] textarea')
  for (const q of ['Liste o que fiz no mes na acme', 'Sim', 'Outra pergunta', 'dezembro de 2026']) {
    await box.fill(q)
    await box.press('Enter')
    await page.waitForTimeout(250)
    const mid = await metrics(page)
    ok(`durante a resposta "${q}" acompanha o fim`, mid && mid.gap < 80, JSON.stringify(mid))
    await page.waitForTimeout(1200)
    const end = await metrics(page)
    ok(`depois de "${q}" está no fim`, end && end.gap < 5, JSON.stringify(end))
  }
  ok(
    'aviso do filtro do OpenRouter aparece',
    (await page.locator('[role="note"]:has-text("[PERSON_NAME]")').count()) === 1,
  )
  await page.screenshot({ path: OUT + '/1-fim-com-aviso.png' })

  // marcas aninhadas do filtro: viram uma marca só, com aviso, e sem rolagem para o lado
  await box.fill('atualize as horas do coopanest')
  await box.press('Enter')
  await page.waitForTimeout(1600)
  const lastText = await page.locator('[data-tool="assistant"] .report-md').last().innerText()
  ok(
    'marcas aninhadas viram uma só',
    lastText.startsWith('[REDACTED]o, me [PERSON_NAME][PERSON_NAME]o que'),
    lastText.slice(0, 60),
  )
  ok(
    'aviso do filtro com [REDACTED]',
    (await page.locator('[role="note"]:has-text("[REDACTED]")').count()) === 1,
  )
  const wide = await page.evaluate(() =>
    [...document.querySelectorAll('[data-tool="assistant"] .overflow-y-auto')].some(
      (x) => x.scrollWidth > x.clientWidth + 1,
    ),
  )
  ok('sem rolagem para o lado', !wide)
  await page.screenshot({ path: OUT + '/1b-marcas-aninhadas.png' })

  // sobe para ler durante uma resposta lenta: não pode puxar para baixo
  await app.evaluate(() => {
    globalThis.__delay = 60
  })
  await box.fill('Resposta lenta')
  await box.press('Enter')
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-tool="assistant"] .overflow-y-auto')].find((x) =>
      x.querySelector('.report-md'),
    )
    el.scrollTop = 200
    el.dispatchEvent(new Event('scroll'))
  })
  await page.waitForTimeout(800)
  const up = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-tool="assistant"] .overflow-y-auto')].find((x) =>
        x.querySelector('.report-md'),
      ).scrollTop,
  )
  ok('subiu para ler: não puxa para baixo', up < 400, String(up))
  ok(
    'mostra "Acompanhar a resposta"',
    (await page.locator('button:has-text("Acompanhar a resposta")').count()) === 1,
  )
  await page.screenshot({ path: OUT + '/2-lendo-acima.png' })
  await page.locator('button:has-text("Acompanhar a resposta")').click()
  await page.waitForTimeout(300)
  ok('botão volta ao fim', (await metrics(page)).gap < 80)
  await page.waitForTimeout(2800)
  await app.evaluate(() => {
    globalThis.__delay = 15
  })

  // troca de ferramenta e volta
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Notas/ })
    .first()
    .click()
  await page.waitForTimeout(300)
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Assistente/ })
    .first()
    .click()
  await page.waitForTimeout(400)
  ok('voltar ao Assistente abre no fim', (await metrics(page)).gap < 5)

  // Fonte: Ajustes e atalho
  await page.keyboard.press('Control+,')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: 'Aumentar texto' }).click()
  await page.waitForTimeout(300)
  const z1 = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getZoomFactor(),
  )
  ok('A+ aumenta para 110%', Math.abs(z1 - 1.1) < 0.01, String(z1))
  await page.screenshot({ path: OUT + '/3-ajustes-110.png' })
  await app.evaluate(({ Menu }) =>
    Menu.getApplicationMenu()
      .items.find((i) => i.label === 'Visualizar')
      .submenu.items.find((i) => i.label === 'Aumentar texto')
      .click(),
  )
  await page.waitForTimeout(300)
  const z2 = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getZoomFactor(),
  )
  ok('menu/atalho Ctrl+= vai para 120%', Math.abs(z2 - 1.2) < 0.01, String(z2))
  ok('Ajustes mostra 120%', (await page.locator('text=120%').count()) >= 1)
  await page.waitForTimeout(800)
  await app.close()

  // reabre: tamanho e conversa no fim
  app = await launch()
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  await page.waitForTimeout(2000)
  const z3 = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getZoomFactor(),
  )
  ok('tamanho lembrado ao reabrir', Math.abs(z3 - 1.2) < 0.01, String(z3))
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Assistente/ })
    .first()
    .click()
  await page.waitForTimeout(800)
  const m = await metrics(page)
  ok('ao reabrir o app, a conversa abre no fim', m && m.gap < 5, JSON.stringify(m))
  await page.screenshot({ path: OUT + '/4-reaberto-120.png' })
  console.log('erros:', JSON.stringify(errors.slice(0, 5)))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
