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
      [
        'c0',
        9,
        'Marina Lopes',
        'marina@cliente.example',
        'Aprovação da proposta do portal',
        0.2,
        false,
        true,
        false,
      ],
      [
        'c1',
        4,
        'GitHub',
        'notifications@github.example',
        '[all-in-one-dev] Release v1.4.0',
        1,
        false,
        false,
        true,
      ],
      [
        'c1',
        5,
        'GitHub',
        'notifications@github.example',
        '[all-in-one-dev] Build passou',
        2,
        true,
        false,
        true,
      ],
      [
        'c0',
        8,
        'Rafael Prado',
        'rafael@parceiro.example',
        'Dúvida no endpoint de guias',
        3,
        true,
        false,
        false,
      ],
      ['c0', 7, 'Loja do Zé', 'ze@loja.example', 'Seu pedido saiu', 5, false, false, true],
      ['c1', 3, 'Contabilidade', 'fiscal@contabil.example', 'Guia do mês', 30, true, true, false],
    ]
    on('email:list', (o) => {
      globalThis.__list = o
      return {
        errors: [],
        more: [],
        unread: Object.fromEntries(globalThis.__accounts.map((a) => [a.id, 1])),
        messages: rows
          .filter((r) => globalThis.__accounts.some((a) => a.id === r[0]))
          .filter((r) => !o.search || r[4].includes(o.search))
          .map(([accountId, uid, name, address, subject, h, seen, attachments, automatic]) => ({
            accountId,
            uid,
            subject,
            seen,
            attachments,
            date: at(h),
            automatic,
            snippet: 'Trecho de ' + subject,
            from: { name, address },
          })),
      }
    })
    on('email:history', (accountId, address) =>
      /marina/.test(address)
        ? [
            { uid: 9, subject: 'Aprovação da proposta do portal', date: at(0.2) },
            { uid: 2, subject: 'Lista de telas do portal', date: at(200) },
          ]
        : [],
    )
    on('email:read', (accountId, uid) => ({
      accountId,
      uid,
      subject: (rows.find((r) => r[0] === accountId && r[1] === uid) ?? rows[0])[4],
      from: ((r) => ({ name: r[2], address: r[3] }))(
        rows.find((r) => r[0] === accountId && r[1] === uid) ?? rows[0],
      ),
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
  // O Início já leu as propostas: reabre para a tela conhecer esta.
  await page.evaluate(() =>
    window.api.proposals.save({
      version: 1,
      proposals: [
        {
          id: 'p1',
          number: '2026-001',
          title: 'Portal do cliente',
          contact: 'A/C: Marina Lopes',
          status: 'sent',
        },
      ],
    }),
  )
  await page.reload()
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
  const list = tool.locator('section[aria-label="Mensagens"]')
  const people = list.locator('ul > li').filter({ has: page.locator('text=Trecho de') })
  const names = async () =>
    (await people.allInnerTexts()).map((t) => t.split('\n').find((l) => l.length > 2)).join()
  await people.nth(2).waitFor()
  ok(
    'só pessoas na lista, das duas contas, da mais nova para a mais antiga',
    (await names()) === 'Marina Lopes,Rafael Prado,Contabilidade',
    await names(),
  )
  const notices = list.locator('section[aria-label="Avisos"]')
  ok(
    'avisos recolhidos, com o resumo de quem mandou',
    /3 avisos de GitHub e Loja do Zé/.test((await notices.innerText()).replace(/\s+/g, ' ')) &&
      (await notices.locator('li').count()) === 0,
  )
  await notices.getByRole('button', { name: /3 avisos/ }).click()
  await notices.locator('li:has-text("GitHub") button').first().click()
  ok('avisos do mesmo remetente ficam juntos', (await notices.locator('li li').count()) === 2)
  await notices.locator('li:has-text("Loja do Zé") button').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mostrar em Pessoas' }).click()
  await people.nth(3).waitFor()
  ok('remetente corrigido vai para Pessoas', (await names()).includes('Loja do Zé'))
  await notices.getByRole('button', { name: /2 avisos/ }).click()

  // Ícone, cor e logo da conta
  const chips = tool.locator('nav[aria-label="Contas de e-mail"]')
  await chips.getByRole('button', { name: /^contato@joao.dev/ }).click()
  ok('a conta filtra na hora', (await names()) === 'Marina Lopes,Rafael Prado,Loja do Zé', await names())
  await chips.getByRole('button', { name: /^Personalizar/ }).click()
  const look = page.getByRole('dialog', { name: /^Personalizar/ })
  await look.getByRole('button', { name: 'Código' }).click()
  await look.getByRole('button', { name: 'Verde' }).click()
  await page.screenshot({ path: OUT + '/4a-icone.png' })
  ok(
    'o ícone e a cor valem na hora, em cima e na lista',
    (await chips.locator('.lucide-code-xml').count()) === 1 &&
      (await people.locator('.lucide-code-xml').count()) === 3 &&
      (await chips.locator('[style*="rgb(15, 122, 98)"] .lucide-code-xml').count()) === 1,
  )
  await look.getByLabel('Arquivo da logo da conta').setInputFiles({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><script>window.INVADIU=4</script><rect width="200" height="100" fill="#0a7"/></svg>',
    ),
  })
  await chips.locator('img').waitFor()
  ok(
    'a logo vira um PNG pequeno, sem script',
    /^data:image\/png;base64,/.test(await chips.locator('img').getAttribute('src')) &&
      (await page.evaluate(() => window.INVADIU)) === undefined,
  )
  await look.getByRole('button', { name: 'Código' }).click()
  await page.keyboard.press('Escape')
  await look.waitFor({ state: 'detached' })
  await chips.getByRole('button', { name: /^Todas/ }).click()

  // Abrir o e-mail hostil
  await people.filter({ hasText: 'Marina Lopes' }).getByRole('button').click()
  const body = page.frameLocator('iframe[title="Conteúdo do e-mail"]')
  await body.locator('text=está tudo certo').waitFor()
  await page.waitForTimeout(400)
  await page.screenshot({ path: OUT + '/4-mensagem.png' })
  const side = tool.getByRole('complementary', { name: 'Sobre o remetente' })
  await side.locator('text=Lista de telas do portal').waitFor()
  ok('conversas anteriores, sem repetir a aberta', (await side.locator('li').count()) === 1)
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
  await side.getByRole('button', { name: /Portal do cliente/ }).click()
  await page.locator('[data-tool="proposals"] input').first().waitFor()
  ok(
    'a proposta da pessoa aparece ao lado e abre',
    await page
      .locator('[data-tool="proposals"]')
      .getByLabel('Título')
      .first()
      .inputValue()
      .then((v) => v === 'Portal do cliente'),
  )
  await nav('E-mail')

  // Atividade no Plano, com volta para a mensagem
  await tool.getByRole('button', { name: 'Virar atividade' }).click()
  await page.getByRole('menuitem', { name: /^Hoje/ }).waitFor()
  await page.screenshot({ path: OUT + '/6-dias.png' })
  ok(
    'mostra quanto cabe no dia',
    /livre|folga/.test(await page.getByRole('menuitem', { name: /^Hoje/ }).innerText()),
  )
  await page.getByRole('menuitem', { name: /^Hoje/ }).click()
  await side.locator('text=Atividade desta mensagem').waitFor()
  ok('o painel mostra a atividade criada', /Para hoje/.test(await side.innerText()))

  await people.filter({ hasText: 'Rafael Prado' }).getByRole('button').click()
  await tool.locator('pre:has-text("<b>não é tag</b>")').waitFor()
  ok('texto puro aparece como texto', true)
  await tool.getByLabel('Buscar nos e-mails').fill('Guia do')
  await page.waitForTimeout(900)
  ok('busca no servidor', (await people.count()) === 1)
  await tool.getByRole('button', { name: 'Salvar em Notas' }).click()
  await page.locator('[data-tool="notes"]', { hasText: 'rafael@parceiro.example' }).waitFor()
  ok('vira nota', true)
  await nav('Plano')
  const task = page.locator('[data-tool="plan"]').locator('text=Responder Marina Lopes').first()
  await task.waitFor()
  await task.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Abrir o e-mail' }).click()
  await tool.getByRole('article', { name: 'Aprovação da proposta do portal' }).waitFor()
  ok('a atividade volta para a mensagem', true)

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
