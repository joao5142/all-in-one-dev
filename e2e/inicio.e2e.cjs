// Início: o que fazer agora, o que espera em cada ferramenta e onde a pessoa parou.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { _electron, ARGS, ELECTRON, testEnv, tempHome, out } = require('./lib.cjs')
const OUT = out('inicio')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const ago = (n) => new Date(Date.now() - n * 864e5)
/** Dias úteis anteriores, do mais novo para o mais antigo. */
const workdays = [1, 2, 3, 4, 5, 6, 7].map(ago).filter((d) => d.getDay() % 6)

/** Repositório com 2 commits que a cópia remota não tem. */
function repo(home) {
  const dir = path.join(home, 'repos', 'app-teste')
  const remote = path.join(home, 'remoto.git')
  fs.mkdirSync(dir, { recursive: true })
  const git = (...a) =>
    execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'pipe' })
  execFileSync('git', ['init', '-q', '--bare', remote])
  git('init', '-q', '-b', 'main')
  git('commit', '-q', '--allow-empty', '-m', 'um')
  git('remote', 'add', 'origin', remote)
  git('push', '-q', '-u', 'origin', 'main')
  git('commit', '-q', '--allow-empty', '-m', 'dois')
  git('commit', '-q', '--allow-empty', '-m', 'tres')
  return dir
}

;(async () => {
  const home = tempHome()
  const dir = repo(home)
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1440, height: 940 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const main = page.locator('div[data-tool="home"]')
  const waiting = main.getByRole('region', { name: 'Esperando você' })
  await waiting.waitFor()
  await main.getByText('O que vai ser hoje?').waitFor()
  ok('app novo: nada esperando', (await waiting.getByText('Nada esperando você.').count()) === 1)
  await page.screenshot({ path: OUT + '/1-novo.png' })

  // Escreve direto no Início
  await main.getByLabel('Nova atividade').fill('Tela de login 2h')
  await page.keyboard.press('Enter')
  await main.getByRole('heading', { name: 'Tela de login' }).waitFor()
  ok(
    'escrever monta o dia',
    /4h livres/.test(await main.getByRole('group', { name: 'O dia de hoje' }).innerText()),
  )

  // Prepara o resto: horas, proposta, e-mail, git e uma atrasada
  await app.evaluate(({ ipcMain, dialog }, dir) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] })
    const on = (ch, fn) => (ipcMain.removeHandler(ch), ipcMain.handle(ch, (_e, ...a) => fn(...a)))
    on('email:accounts', () => [{ id: 'c0', email: 'eu@joao.dev', label: 'joao.dev', provider: 'imap', host: 'x', port: 993, user: '', hasPassword: true }])
    const mail = (uid, name, automatic) => ({ accountId: 'c0', uid, subject: 'Assunto ' + uid, from: { name, address: name + '@x.com' }, date: new Date().toISOString(), seen: false, attachments: false, automatic, snippet: '' })
    on('email:list', () => ({ errors: [], more: [], unread: { c0: 3 }, messages: [mail(3, 'Carla', false), mail(2, 'Rafael', false), mail(1, 'GitHub', true)] }))
    on('email:history', () => [])
    on('email:read', (accountId, uid) => ({ accountId, uid, subject: 'Assunto ' + uid, from: { name: 'Carla', address: 'Carla@x.com' }, to: [], cc: [], date: '', html: null, text: 'oi', attachments: [] }))
  }, dir) // prettier-ignore
  const setup = { days: [iso(workdays[2]), iso(workdays[1])], soon: iso(ago(-3)) }
  await page.evaluate(async ({ days, soon }) => {
    const project = await window.api.hours.saveProject({ name: 'Portal', client: 'Acme', billing: 'log', trackHours: true })
    for (const date of days) await window.api.hours.addEntry(project.id, { date, title: 'x', minutes: 480 })
    await window.api.proposals.save({ version: 1, proposals: [{ id: 'p', number: '2026-013', title: 'Vistorias', client: 'Horus', status: 'sent', validUntil: soon, billing: 'fixed', fixedAmount: 26400 }] })
    await window.api.projects.addFolder('Acme')
  }, setup) // prettier-ignore
  await page.evaluate(() =>
    window.api.kv.set(
      'plan',
      JSON.stringify({ version: 1, state: { view: 'day', capacity: { perDay: 360, days: {} }, fronts: [
        { id: 'f1', name: 'Roteriê', tone: 2, hoursProject: null, outcomes: {} },
      ] } }),
    ),
  ) // prettier-ignore
  await page.waitForTimeout(500)
  await page.reload()
  await waiting.getByText('2 commits ainda não enviados').waitFor({ timeout: 15000 })
  const text = (await waiting.innerText()).replace(/\n/g, ' | ')
  ok('e-mail: só pessoas contam', /2 pessoas escreveram/.test(text), text)
  ok(
    'proposta para vencer',
    /Proposta vence em 3 dias/.test(text) && /Vistorias, Horus, R\$ 26\.400,00/.test(text),
  )
  ok('dia sem lançamento', /ficou sem lançamento|dias sem lançamento/.test(text))
  ok('commits do repositório certo', /app-teste, branch main/.test(text))

  // Mais atividades: o desenho do dia, escolher, concluir, focar
  await main.getByRole('button', { name: 'Nova atividade' }).click()
  const field = main.getByRole('textbox', { name: 'Nova atividade' })
  for (const t of ['Corrigir a sessão 1h30 #roterie', 'Pagar a guia 10min']) {
    await field.fill(t)
    await page.keyboard.press('Enter')
  }
  await main.getByRole('button', { name: 'Nova atividade' }).click()
  const day = main.getByRole('group', { name: 'O dia de hoje' })
  ok('um bloco por atividade', (await day.getByRole('button').count()) === 3)
  await day.getByRole('button', { name: /Corrigir a sessão/ }).click()
  ok(
    'clicar num bloco põe ele em "Agora"',
    await main.getByRole('heading', { name: 'Corrigir a sessão' }).isVisible(),
  )
  await main.getByRole('button', { name: 'Concluir' }).click()
  ok('concluir passa para a próxima', await main.getByRole('heading', { name: 'Tela de login' }).isVisible())
  await page.screenshot({ path: OUT + '/2-dia.png' })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'papel'))
  await page.waitForTimeout(400)
  await page.screenshot({ path: OUT + '/3-papel.png' })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'grafite'))
  await main.getByRole('button', { name: 'Focar' }).click()
  await main.getByText('Focando').waitFor()
  ok('focar mostra o relógio aqui mesmo', /\d\d:\d\d/.test(await main.getByTitle('Abrir o Foco').innerText()))

  // Hoje não, e continua escondido ao reabrir
  await waiting.getByRole('button', { name: /^Hoje não: 2 commits/ }).click()
  await page.waitForTimeout(600)
  await page.reload()
  await waiting.getByText('2 pessoas escreveram').waitFor()
  await page.waitForTimeout(2500)
  ok('"Hoje não" vale até amanhã', (await waiting.getByText('commits').count()) === 0)

  // As ações levam ao lugar certo
  await waiting.getByRole('button', { name: 'Lançar' }).click()
  await page.waitForTimeout(700)
  ok('Lançar abre as Horas pronto para escrever', await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'O que foi feito')) // prettier-ignore
  const goHome = () => page.locator('nav[aria-label="Navegação"] button[data-tool="home"]').click()
  await goHome()
  await waiting.getByRole('button', { name: 'Abrir' }).click()
  await page.getByRole('group', { name: 'Folha da proposta' }).waitFor()
  ok('Abrir vai para a folha da proposta', true)
  await goHome()
  await waiting.getByRole('button', { name: 'Ler' }).click()
  await page.locator('div[data-tool="email"]').getByText('Carla').first().waitFor()
  ok('Ler abre o e-mail', true)
  await goHome()
  await page.setViewportSize({ width: 1060, height: 700 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: OUT + '/4-estreito.png' })

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
