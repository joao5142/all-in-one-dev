// E-mail: a tela com um servidor de mentira (o IMAP de verdade é testado em email.test.ts).
// Aqui o que importa: HTML hostil não roda nem busca nada, links pedem confirmação.
const { _electron, ARGS, ELECTRON, testEnv, tempHome, out } = require('./lib.cjs')
const OUT = out('email')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = tempHome()

const HOSTIL = `<style>@import url(https://mau.example/a.css); .x{background:url(https://mau.example/b.png)}</style>
<script>window.top.INVADIU=1</script><img src=x onerror="window.top.INVADIU=2"><img src="https://rastreio.example/p.gif">
<form action="https://mau.example"><input name=senha></form><iframe src="https://mau.example"></iframe>
<p style="background-image:url('https://mau.example/c.png')">Oi João, revisamos e <b>está tudo certo</b> para começar em janeiro.</p>
<p>Segue o contrato. <a href="https://golpe.example/entrar">www.banco.com.br</a> · <a href="https://joao.dev/portal">ver o portal</a> · <a href="javascript:window.top.INVADIU=3">clique</a></p>`

async function fake(app) {
  await app.evaluate(({ ipcMain, shell }, HOSTIL) => {
    globalThis.__opened = []
    globalThis.__accounts = []
    shell.openExternal = async (u) => void globalThis.__opened.push(u)
    const on = (ch, fn) => (ipcMain.removeHandler(ch), ipcMain.handle(ch, (_e, ...a) => fn(...a)))
    on('email:accounts', () => globalThis.__accounts)
    on('email:guess', (e) =>
      /hotmail/.test(e)
        ? { provider: 'microsoft', host: 'x' }
        : { provider: 'imap', host: 'imap.' + e.split('@')[1] },
    )
    on('email:test', (i) => {
      if (i.password !== 'certa') throw new Error('O servidor recusou o usuário ou a senha.')
      return 12
    })
    on('email:save', ({ password, ...i }) => {
      const account = { user: '', ...i, id: 'c' + globalThis.__accounts.length, hasPassword: !!password }
      globalThis.__accounts.push(account)
      return { account, secure: true }
    })
    const at = (h) => new Date(Date.now() - h * 3600e3).toISOString()
    const rows = [
      ['c0', 9, 'Marina Lopes', 'Aprovação da proposta do portal', 0.2, false, true],
      ['c1', 4, 'GitHub', '[all-in-one-dev] Release v1.4.0', 1, false, false],
      ['c0', 8, 'Rafael Prado', 'Dúvida no endpoint de guias', 3, true, false],
      ['c1', 3, 'Contabilidade', 'Guia do mês', 30, true, true],
    ]
    on('email:list', (o) => {
      globalThis.__list = o
      return {
        errors: [],
        more: false,
        unread: Object.fromEntries(globalThis.__accounts.map((a) => [a.id, 1])),
        messages: rows
          .filter((r) => globalThis.__accounts.some((a) => a.id === r[0]))
          .filter((r) => (!o.accountId || r[0] === o.accountId) && (!o.search || r[3].includes(o.search)))
          .map(([accountId, uid, name, subject, h, seen, attachments]) => ({
            accountId,
            uid,
            subject,
            seen,
            attachments,
            date: at(h),
            from: { name, address: 'x@exemplo.com' },
          })),
      }
    })
    on('email:read', (accountId, uid) => ({
      accountId,
      uid,
      subject: 'Aprovação da proposta do portal',
      from: { name: 'Marina Lopes', address: 'marina@cliente.example' },
      to: ['contato@joao.dev'],
      cc: [],
      date: at(0.2),
      html: uid === 9 ? HOSTIL : null,
      text: uid === 9 ? '' : 'Só texto\n<b>não é tag</b>',
      attachments:
        uid === 9 ? [{ index: 0, name: 'contrato.pdf', type: 'application/pdf', size: 320000 }] : [],
    }))
  }, HOSTIL)
}

;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  const requests = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => /^https?:/.test(r.url()) && requests.push(r.url()))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await fake(app)
  const nav = (n) =>
    page
      .locator('nav[aria-label="Navegação"] button')
      .filter({ hasText: new RegExp('^' + n) })
      .click()
  await nav('E-mail')
  const tool = page.locator('[data-tool="email"]')
  await page.waitForTimeout(500)
  await page.screenshot({ path: OUT + '/1-vazio.png' })

  // Adicionar conta
  await tool.getByRole('button', { name: 'Adicionar conta' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('E-mail', { exact: true }).fill('eu@hotmail.com')
  await dialog.getByLabel('Senha', { exact: true }).click()
  await dialog.locator('text=ainda não funcionam').waitFor()
  ok(
    'Outlook e Hotmail avisam que não dá',
    await dialog.getByRole('button', { name: 'Testar e adicionar' }).isDisabled(),
  )
  await dialog.getByLabel('E-mail', { exact: true }).fill('contato@joao.dev')
  await dialog.getByLabel('Senha', { exact: true }).fill('errada')
  await page.waitForTimeout(200)
  ok(
    'servidor preenchido sozinho',
    (await dialog.getByLabel('Servidor IMAP').inputValue()) === 'imap.joao.dev',
  )
  await page.screenshot({ path: OUT + '/2-conta.png' })
  await dialog.getByRole('button', { name: 'Testar e adicionar' }).click()
  await dialog.locator('[role="alert"]:has-text("recusou")').waitFor()
  ok('conta que não conecta não é guardada', (await app.evaluate(() => globalThis.__accounts.length)) === 0)
  await dialog.getByLabel('Senha', { exact: true }).fill('certa')
  await dialog.getByRole('button', { name: 'Testar e adicionar' }).click()
  await dialog.waitFor({ state: 'detached' })
  await tool.getByRole('button', { name: 'Adicionar conta' }).click()
  await dialog.getByRole('radio', { name: /Gmail/ }).click()
  await dialog.getByLabel('E-mail', { exact: true }).fill('joao@gmail.com')
  await dialog.getByLabel('Senha de app').fill('certa')
  await page.screenshot({ path: OUT + '/3-gmail.png' })
  await dialog.getByRole('button', { name: 'Testar e adicionar' }).click()
  await dialog.waitFor({ state: 'detached' })
  await tool.locator('section[aria-label="Mensagens"] li').nth(3).waitFor()
  ok(
    'as duas contas juntas, da mais nova para a mais antiga',
    (await tool.locator('section[aria-label="Mensagens"] li').allInnerTexts())
      .map((t) => t.split('\n')[0])
      .join() === 'Marina Lopes,GitHub,Rafael Prado,Contabilidade',
  )

  // Abrir o e-mail hostil
  await tool.locator('li:has-text("Marina Lopes") button').click()
  const body = page.frameLocator('iframe[title="Conteúdo do e-mail"]')
  await body.locator('text=está tudo certo').waitFor()
  await page.waitForTimeout(400)
  await page.screenshot({ path: OUT + '/4-mensagem.png' })
  ok('nenhum script rodou', (await page.evaluate(() => window.INVADIU)) === undefined)
  ok('nada foi buscado na internet', requests.length === 0, requests.join())
  ok('sem formulário nem quadro', (await body.locator('form, input, iframe, script').count()) === 0)
  ok('avisa das imagens bloqueadas', (await tool.locator('text=imagens externas bloqueadas').count()) === 1)

  // Links
  await body.locator('text=www.banco.com.br').click()
  const confirm = page.getByRole('dialog')
  await confirm.locator('text=leva a outro site').waitFor()
  ok(
    'link enganoso mostra o endereço real',
    (await confirm.innerText()).includes('https://golpe.example/entrar'),
  )
  await page.screenshot({ path: OUT + '/5-golpe.png' })
  await confirm.getByRole('button', { name: 'Cancelar' }).click()
  await body.locator('text=ver o portal').click()
  await confirm.getByRole('button', { name: 'Abrir' }).click()
  await page.waitForTimeout(200)
  ok(
    'abre no navegador só o confirmado',
    (await app.evaluate(() => globalThis.__opened.join())) === 'https://joao.dev/portal',
  )
  await body.locator('text=clique').click()
  await page.waitForTimeout(150)
  ok(
    'javascript: não vira link',
    (await page.getByRole('dialog').count()) === 0 &&
      (await page.evaluate(() => window.INVADIU)) === undefined,
  )

  // Texto puro, busca, tarefa e nota
  await tool.locator('li:has-text("Rafael Prado") button').click()
  await tool.locator('pre:has-text("<b>não é tag</b>")').waitFor()
  ok('texto puro aparece como texto', true)
  await tool.getByLabel('Buscar nos e-mails').fill('Guia do')
  await page.waitForTimeout(900)
  ok('busca no servidor', (await tool.locator('section[aria-label="Mensagens"] li').count()) === 1)
  await tool.getByRole('button', { name: 'Criar tarefa' }).click()
  await tool.getByRole('button', { name: 'Salvar em Notas' }).click()
  await page.locator('[data-tool="notes"]', { hasText: 'marina@cliente.example' }).waitFor()
  ok('vira nota', true)
  await nav('Foco')
  await page.locator('[data-tool="focus"]', { hasText: 'Responder Marina Lopes' }).waitFor()
  ok('vira tarefa', true)

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
