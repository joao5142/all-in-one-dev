// Horas → "Atualizar horas": levanta os dias depois do último lançamento, o assistente escreve os textos
// (aqui de mentira) e só grava no clique.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  cp = require('child_process')
const OUT = out('horas-atualizar')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const daysAgo = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return iso(d)
}
const LAST = daysAgo(5)
const D1 = daysAgo(3)
const D2 = daysAgo(1)

// Repositório com commits antes e depois do último lançamento.
const repo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ds-repos-')), 'coop-web')
fs.mkdirSync(repo, { recursive: true })
const git = (args, date) =>
  cp.execFileSync('git', ['-C', repo, ...args], {
    env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00`, GIT_COMMITTER_DATE: `${date}T12:00:00` },
    stdio: 'pipe',
  })
cp.execFileSync('git', ['init', '-q', '-b', 'main', repo])
git(['config', 'user.email', 'eu@joao.dev'], LAST)
git(['config', 'user.name', 'João'], LAST)
let n = 0
for (const [date, msg] of [
  [LAST, 'feat: já lançado'],
  [D1, 'feat: filtro de associados por situação'],
  [D1, 'test: busca de associados'],
  [D2, 'fix: importação de planilha com acento'],
]) {
  fs.writeFileSync(path.join(repo, `f${n++}.txt`), msg)
  git(['add', '.'], date)
  git(['commit', '-q', '-m', msg], date)
}

;(async () => {
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: { ...testEnv(home, { OPENROUTER_API_KEY: 'sk-or-v1-teste-e2e' }) },
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.waitForTimeout(500)

  // Fonte do assistente e projeto ligado a ela
  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, repo)
  await page.evaluate(
    async ({ LAST }) => {
      await window.api.assistant.addReadFolder()
      await window.api.assistant.saveSettings({ gitIdentities: ['eu@joao.dev'] })
      const p = await window.api.hours.saveProject({
        name: 'Coopanest',
        billing: 'hourly',
        hourlyRate: 100,
        sources: ['coop-web'],
      })
      await window.api.hours.addEntry(p.id, { date: LAST, title: 'Tela de login', minutes: 420 })
    },
    { LAST },
  )
  // O assistente de mentira: escreve só o primeiro dia (o outro fica com o título do commit).
  await app.evaluate(({ ipcMain }, D1) => {
    ipcMain.removeHandler('hours:update-write')
    ipcMain.handle('hours:update-write', async () => {
      globalThis.__writes = (globalThis.__writes ?? 0) + 1
      await new Promise((r) => setTimeout(r, 400))
      return {
        model: 'google/gemini-2.5-flash',
        days: [
          {
            date: D1,
            title: 'Filtro de associados por situação',
            details: '- Filtro por situação na lista de associados\n- Testes da busca',
          },
        ],
      }
    })
  }, D1)

  await nav(page, 'Horas')
  await page.waitForTimeout(800)
  await page.getByRole('button', { name: 'Atualizar horas' }).click()
  const drawer = page.locator('aside[aria-label="Atualizar horas · Coopanest"]')
  await drawer.waitFor()
  await page.waitForTimeout(150)
  await page.screenshot({ path: OUT + '/1-escrevendo.png' })
  await drawer.locator('text=O assistente está escrevendo').waitFor({ state: 'detached', timeout: 5000 })
  const writeCalls = await app.evaluate(() => globalThis.__writes)
  ok('o assistente foi chamado uma vez', writeCalls === 1)
  ok(
    'período começa depois do último lançamento',
    (await drawer.locator('text=depois do último lançamento').count()) === 1,
  )
  ok('fonte com 3 commits', (await drawer.locator('text=coop-web · 3 commits').count()) === 1)
  const cards = drawer.locator('[data-day]')
  ok('só os dias com atividade', (await cards.count()) === 2, String(await cards.count()))
  ok(
    'título escrito pelo assistente',
    (await drawer.locator(`[data-day="${D1}"] input[aria-label^="Título"]`).inputValue()) ===
      'Filtro de associados por situação',
  )
  ok(
    'sem texto do assistente, fica o commit',
    (await drawer.locator(`[data-day="${D2}"] input[aria-label^="Título"]`).inputValue()) ===
      'Importação de planilha com acento',
  )
  ok(
    'horas sugeridas = dia típico',
    (await drawer.locator(`[data-day="${D1}"] input[aria-label^="Horas"]`).inputValue()) === '7:00',
  )
  ok(
    'nada gravado antes do clique',
    (await page.evaluate(() => document.body.innerText)).includes('Gravar 2 dias'),
  )
  await page.screenshot({ path: OUT + '/2-pronto.png' })

  // Ajusta: tira o segundo dia, muda as horas do primeiro
  await drawer.locator(`[data-day="${D2}"] input[type="checkbox"]`).uncheck()
  await drawer.locator(`[data-day="${D1}"] input[aria-label^="Horas"]`).fill('6:30')
  ok('rodapé soma o que está marcado', (await drawer.locator('text=1 dia · 6:30').count()) === 1)
  await drawer.getByRole('button', { name: 'Gravar 1 dia' }).click()
  await drawer.waitFor({ state: 'detached', timeout: 5000 })
  await page.waitForTimeout(400)
  const saved = await page.evaluate(
    async (month) => {
      const cfg = await window.api.hours.config()
      const p = cfg.projects[0]
      return window.api.hours.month(p.id, month)
    },
    D1.slice(0, 7),
  )
  const got = saved.find((e) => e.date === D1)
  ok(
    'gravou o dia revisado',
    got && got.minutes === 390 && got.title === 'Filtro de associados por situação',
    JSON.stringify(got),
  )
  ok('não gravou o dia desmarcado', !saved.some((e) => e.date === D2))
  await page.screenshot({ path: OUT + '/3-gravado.png' })

  // De novo: o período agora começa depois do dia gravado
  await page.getByRole('button', { name: 'Atualizar horas' }).click()
  await drawer.waitFor()
  await drawer.locator('[data-day]').first().waitFor()
  ok('reabrir levanta só o que falta', (await drawer.locator('[data-day]').count()) === 1)
  await drawer.getByRole('button', { name: 'Cancelar' }).click()
  ok('cancelar fecha', (await drawer.count()) === 0)

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
