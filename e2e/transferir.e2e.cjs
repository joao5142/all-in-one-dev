// Transferir: o app abre o link e uma página de verdade (a do celular, em outra janela do
// Chromium) conecta por WebRTC Direct só com o que está no QR code. Vai e volta arquivo.
const { _electron, ARGS, ELECTRON, testEnv, tempHome, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  http = require('http'),
  { randomBytes } = require('crypto')
const { chromium, devices } = require('playwright-core')
const OUT = out('transferir')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = tempHome()
const SITE = path.resolve(__dirname, '../site')

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const server = http.createServer((req, res) => {
  const file = path.join(SITE, req.url === '/enviar/' ? '/enviar/index.html' : req.url)
  if (!file.startsWith(SITE) || !fs.existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
  res.end(fs.readFileSync(file))
})

;(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const downloads = path.join(home, 'Downloads')
  await app.evaluate(({ app }, dir) => app.setPath('downloads', dir), downloads)

  const files = [
    ['relatorio.pdf', 3_000_000],
    ['foto.png', 120_000],
  ].map(([name, size]) => {
    const file = path.join(home, name)
    fs.writeFileSync(file, randomBytes(size))
    return file
  })
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths })
  }, files)

  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Transferir/ })
    .click()
  const tool = page.locator('[data-tool="transfer"]')
  ok('fechado: a rede não está aberta', !(await page.evaluate(() => window.api.transfer.state())).active)
  await page.screenshot({ path: OUT + '/1-inicio.png' })
  await tool.getByRole('button', { name: 'Adicionar' }).click()
  await tool.locator('text=relatorio.pdf').waitFor()
  await tool.getByRole('button', { name: 'Abrir link' }).first().click()
  await tool.locator('svg[aria-label="QR code do link de transferência"]').waitFor()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/2-qr.png' })
  const { url } = await page.evaluate(() => window.api.transfer.state())
  ok(
    'o QR aponta para a página do projeto',
    url.startsWith('https://joao5142.github.io/all-in-one-dev/enviar/#1~'),
  )

  // O "celular": um navegador de verdade, fora do app, com a página servida daqui e o mesmo final do link.
  const root = process.platform === 'linux' && process.getuid?.() === 0
  const browser = await chromium.launch({ channel: 'chrome', args: root ? ['--no-sandbox'] : [] })
  const phone = await browser.newPage({
    ...devices['Pixel 7'],
    acceptDownloads: true,
  })
  const got = {}
  phone.on('download', (d) => (got[d.suggestedFilename()] = d.path()))
  await phone.goto(`http://localhost:${server.address().port}/enviar/#${url.split('#')[1]}`)
  phone.on('pageerror', (e) => errors.push('celular: ' + e))
  await phone.locator('#pronto').waitFor({ timeout: 25000 })
  ok('conectou direto, sem servidor', true)
  ok('a lista aparece no celular', (await phone.locator('#lista li').count()) === 2)
  await tool.locator('h2:has-text("conectado")').waitFor()
  await phone.screenshot({ path: OUT + '/3-celular.png' })

  // Do PC para o celular
  await phone.getByRole('button', { name: 'Baixar tudo' }).click()
  await phone.locator('#lista li:has-text("foto.png") small:has-text("Baixado")').waitFor({ timeout: 30000 })
  await page.waitForTimeout(800)
  let same = true
  for (const f of files) same &&= fs.readFileSync(await got[path.basename(f)]).equals(fs.readFileSync(f))
  ok('os arquivos chegaram idênticos', same)

  // Do celular para o PC
  const video = randomBytes(5_000_000)
  await phone.locator('#arquivos').setInputFiles([
    { name: 'video.mp4', mimeType: 'video/mp4', buffer: video },
    { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('foto') },
  ])
  const dialog = page.getByRole('dialog', { name: /quer enviar 2 arquivos/ })
  await dialog.waitFor()
  ok('nada gravado antes de aceitar', !fs.existsSync(path.join(downloads, 'All in One Dev', 'video.mp4')))
  await page.screenshot({ path: OUT + '/4-receber.png' })
  await dialog.getByRole('button', { name: 'Receber' }).click()
  await phone.locator('text=Tudo enviado.').waitFor({ timeout: 30000 })
  ok(
    'gravou igual na pasta',
    fs.readFileSync(path.join(downloads, 'All in One Dev', 'video.mp4')).equals(video),
  )
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/5-feito.png' })
  await phone.screenshot({ path: OUT + '/6-celular-feito.png' })

  // Recusar
  await phone
    .locator('#arquivos')
    .setInputFiles([{ name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }])
  await page.getByRole('dialog').getByRole('button', { name: 'Recusar' }).click()
  await phone.locator('text=O computador recusou').waitFor()
  ok('recusar avisa o celular', true)

  await tool.getByRole('button', { name: 'Encerrar link' }).click()
  await phone.locator('text=Conexão encerrada').waitFor({ timeout: 40000 })
  ok('encerrar fecha dos dois lados', true)

  // Um PC que não responde (é o que o firewall causa): o celular diz onde procurou.
  const dead = url.split('#')[1].replace(/~\d+~/, '~9~')
  await phone.goto('about:blank')
  await phone.goto(`http://localhost:${server.address().port}/enviar/#${dead}`)
  await phone.locator('text=O computador não respondeu').waitFor({ timeout: 40000 })
  ok(
    'diz onde procurou o computador',
    /Procurei em [\d.]+/.test(await phone.locator('#aviso-texto').innerText()),
  )
  await phone.screenshot({ path: OUT + '/7-sem-resposta.png' })

  // O aviso do firewall na tela (só o Windows dá esse estado; aqui ele vem de mentira).
  await app.evaluate(
    ({ BrowserWindow }, state) => {
      BrowserWindow.getAllWindows()[0].webContents.send('transfer:event', state)
    },
    {
      ...(await page.evaluate(() => window.api.transfer.state())),
      active: true,
      url,
      firewall: 'blocked',
      reached: false,
    },
  )
  await tool.getByRole('alert').getByRole('button', { name: 'Liberar' }).waitFor()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/8-firewall.png' })
  ok('avisa quando o firewall barra', true)
  await app.evaluate(
    ({ BrowserWindow }, state) => BrowserWindow.getAllWindows()[0].webContents.send('transfer:event', state),
    {
      ...(await page.evaluate(() => window.api.transfer.state())),
      active: true,
      url,
      firewall: 'other',
      firewallOther: 'AVG Antivirus',
      reached: false,
      device: null,
    },
  )
  await page.getByText('firewall do AVG Antivirus').waitFor()
  await page.screenshot({ path: OUT + '/9-antivirus.png' })
  ok('avisa do firewall do antivírus', true)

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await browser.close()
  await app.close()
  server.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
