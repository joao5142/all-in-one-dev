// Detalhes que já incomodaram: tabela crua no Docs, linha que muda de altura ao clicar,
// e-mail que parecia vazio enquanto carregava, aviso do filtro do OpenRouter que sempre voltava.
const { _electron, ARGS, ELECTRON, testEnv, tempHome, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('detalhes')
const TABLE = '| # | Tema | Progresso |\n|---|------|------------| \n| T1 | Equipe | Concluído\n| T2 | **Segurança** | A fazer |\n' // prettier-ignore
const NOTE = '# Um\n\n## Dois\n\n### Três\n\n#### Quatro `código`\n\nCom **negrito**, `código` e [link](https://x.com)\n\n- item\n\n> citação\n\nFim.\n' // prettier-ignore
;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(tempHome()) })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewportSize({ width: 1360, height: 900 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.waitForTimeout(400)
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  fs.mkdirSync(path.join(root, 'Wiki/cofre'), { recursive: true })
  fs.writeFileSync(path.join(root, 'Wiki/cofre/Alturas.md'), NOTE)
  fs.writeFileSync(path.join(root, 'Docs/Impacto.md'), `---\nstatus: Draft\n---\n# Impacto\n\nTexto.\n\n${TABLE}\nFim.\n`) // prettier-ignore
  const mark = '[ADDRESS]'
  const chat = (id, title, texts) => ({
    id,
    title,
    updatedAt: Date.now(),
    messages: texts.map((text, i) => ({ id: id + i, role: i % 2 ? 'assistant' : 'user', text, activities: [], usage: null, error: null })), // prettier-ignore
  })
  const state = {
    chats: [
      chat('a', 'Afetada', ['Oi', `Moro em ${mark}`]),
      chat('b', 'Antiga', ['Oi', `Em ${mark}`, 'E agora?', 'Tudo certo']),
    ],
    currentId: 'b',
    recentModels: [],
  }
  await page.evaluate((s) => window.api.kv.set('assistant-chats', s), JSON.stringify({ state, version: 1 }))
  await app.evaluate(({ ipcMain }) => {
    const on = (ch, fn) => (ipcMain.removeHandler(ch), ipcMain.handle(ch, (_e, ...a) => fn(...a)))
    on(
      'email:accounts',
      () =>
      ['joao.dev', 'loja.example'].map((d, i) => ({ id: 'c' + i, label: d, email: 'eu@' + d, provider: 'imap', host: 'imap.' + d, port: 993, user: '', hasPassword: true })), // prettier-ignore
    )
    on('email:list', () => new Promise((done) => (globalThis.__reply = done)))
  })
  await page.reload()
  await page.waitForTimeout(800)
  const nav = (id) => page.locator(`nav[aria-label="Navegação"] button[data-tool="${id}"]`).click()

  // ---------- Docs
  await nav('docs')
  const docs = page.locator('div[data-tool="docs"]')
  await docs.getByRole('button', { name: /Impacto/ }).first().click() // prettier-ignore
  await docs.getByRole('button', { name: 'Editar', exact: true }).click()
  await page.waitForTimeout(500)
  const table = docs.locator('.cm-lp-table table')
  ok('Docs: tabela com espaço no fim dos traços aparece pronta', (await table.locator('tr').count()) === 3)
  const look = (el) => el.evaluate((e) => { const c = getComputedStyle(e); return [c.fontSize, c.lineHeight, c.color, e.offsetHeight].join() }) // prettier-ignore
  const edit = await look(table)
  await page.screenshot({ path: OUT + '/1-docs.png' })
  await docs.getByRole('button', { name: 'Leitura', exact: true }).click()
  await page.waitForTimeout(300)
  const read = await look(docs.locator('.doc-read table').first())
  ok('Docs: a tabela é igual em Editar e em Leitura', edit === read, `${edit} | ${read}`)

  // ---------- Wiki
  await nav('wiki')
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Buscar', exact: true }).fill('Alturas')
  await page.getByRole('option', { name: /Alturas\.md/ }).click()
  const wiki = page.locator('div[data-tool="wiki"]')
  await wiki.getByRole('button', { name: 'Editar', exact: true }).click()
  await page.waitForTimeout(400)
  const lines = wiki.locator('.cm-line')
  // Altura de cada linha e onde a última palavra dela está pousada.
  const measure = () =>
    lines.evaluateAll((all) =>
      all.map((el) => {
        const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        let last = null
        while (walk.nextNode()) if (walk.currentNode.data.trim()) last = walk.currentNode
        const range = document.createRange()
        if (last) range.selectNodeContents(last)
        const y = last ? range.getBoundingClientRect().bottom : 0
        return [el.getBoundingClientRect().height, y].map((n) => n.toFixed(2)).join('/')
      }),
    )
  await lines.getByText('Fim.').click()
  await page.waitForTimeout(250)
  const before = await measure()
  const moved = []
  for (let i = 0; i < before.length; i++) {
    if (before[i].endsWith('/0.00')) continue
    await lines.nth(i).click({ position: { x: 40, y: 12 } })
    await page.waitForTimeout(220)
    const now = await measure()
    if (now.join() !== before.join()) moved.push(NOTE.split('\n')[i])
  }
  ok('Wiki: clicar não muda a altura de nenhuma linha', moved.length === 0, moved.join(' | '))

  // ---------- E-mail
  await nav('email')
  const email = page.locator('div[data-tool="email"]')
  await email.getByText('Buscando as mensagens das 2 contas…').waitFor()
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/2-email.png' })
  ok('E-mail: carregando não parece vazio', (await email.getByText(/vazia|Escolha uma mensagem/).count()) === 0) // prettier-ignore
  await app.evaluate(() => globalThis.__reply({ messages: [], errors: [], unread: {}, more: [] }))
  await email.getByText('Caixa de entrada vazia.').waitFor()
  ok('E-mail: só diz que está vazio depois da resposta', (await email.getByRole('status').count()) === 0)

  // ---------- Assistente
  await nav('assistant')
  const assistant = page.locator('div[data-tool="assistant"]')
  const notice = assistant.getByText('O filtro de dados pessoais do OpenRouter está ligado.')
  await assistant.getByText('Tudo certo').waitFor()
  ok('Assistente: conversa antiga não acusa o filtro', (await notice.count()) === 0)
  await assistant.getByRole('button', { name: /Afetada/ }).first().click() // prettier-ignore
  await notice.waitFor()
  await assistant.getByRole('button', { name: 'Não mostrar mais' }).click()
  ok('Assistente: o aviso some', (await notice.count()) === 0)
  await page.waitForTimeout(700)
  await page.reload()
  await page.waitForTimeout(800)
  await nav('assistant')
  await assistant.getByText('Moro em').waitFor()
  ok('Assistente: e não volta ao reabrir', (await notice.count()) === 0)

  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
