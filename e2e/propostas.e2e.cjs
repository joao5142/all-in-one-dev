const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('propostas')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const launch = () => _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()
;(async () => {
  let app = await launch()
  let page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  await app.evaluate(({ dialog, shell }) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: globalThis.__target })
    shell.openPath = async () => ''
    shell.showItemInFolder = () => {}
  })

  // ---------- Propostas
  await nav(page, 'Propostas')
  await page.waitForTimeout(500)
  await page.screenshot({ path: OUT + '/1-vazio.png' })
  await page.getByRole('button', { name: 'Nova proposta' }).first().click()
  await page.waitForTimeout(300)
  const T = '[data-tool="proposals"] '
  const tool = page.locator('div[data-tool="proposals"]')
  await tool.getByLabel('Título', { exact: true }).fill('Portal do cooperado · módulo de guias')
  await tool.getByLabel('Cliente', { exact: true }).fill('Acme Rio')
  await tool.getByLabel('A quem vai').fill('A/C: Financeiro')
  const money = page.locator(T + 'label:has-text("Valor por hora") input')
  await money.fill('160')
  await money.blur()
  const entry = page.locator(T + 'label:has-text("Entrada") input')
  await entry.fill('30')
  await entry.blur()
  const weeks = page.locator(T + 'label:has-text("Prazo") input')
  await weeks.fill('8')
  await weeks.blur()
  const steps = [
    ['Descoberta e desenho das telas', 'Entrevistas com o financeiro e protótipo aprovado', '24'],
    ['API de guias e regras de glosa', 'Endpoints, validação TISS 4.01 e fila SQS', '96'],
    ['Telas do portal', 'Lista, detalhe e ações em lote', '80'],
    ['Homologação e implantação', 'Testes com 3 cooperados e deploy', '40'],
  ]
  for (let i = 0; i < steps.length; i++) {
    if (i > 0) await tool.getByRole('group', { name: 'Total' }).getByRole('button', { name: 'Etapa' }).click()
    await page.getByLabel(`Título da etapa ${i + 1}`).fill(steps[i][0])
    await page.getByLabel(`Descrição da etapa ${i + 1}`).fill(steps[i][1])
    const h = page.getByLabel(`Horas da etapa ${i + 1}`)
    await h.fill(steps[i][2])
    await h.blur()
  }
  await tool
    .getByLabel('Contexto')
    .fill('O financeiro gasta cerca de dois dias por mês conferindo guias à mão.')
  await tool.getByRole('button', { name: 'Editar fora do escopo' }).click()
  await tool
    .getByLabel('Fora do escopo (um item por linha)')
    .fill('App mobile do cooperado\nIntegração com o sistema contábil')
  await page.waitForTimeout(900)
  ok(
    'total = 240 h × R$ 160',
    await tool
      .getByRole('group', { name: 'Total' })
      .innerText()
      .then((t) => t.includes('240 h') && t.includes('R$ 38.400,00')),
  )
  ok(
    'folha e painel mostram a entrada de 30%',
    (await tool.getByRole('group', { name: 'Folha da proposta' }).innerText()).includes('R$ 11.520,00') &&
      (await tool.locator('aside').innerText()).includes('4 parcelas de R$ 6.720,00'),
  )
  const file = path.join(root, 'Propostas/propostas.json')
  ok(
    'gravou em Propostas/propostas.json',
    fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).proposals[0].steps.length === 4,
  )
  await page.screenshot({ path: OUT + '/2-editor.png' })

  // PDF
  await app.evaluate((_e, t) => {
    globalThis.__target = t
  }, OUT + '/proposta.pdf')
  await page.getByRole('button', { name: 'Gerar PDF' }).click()
  await page.waitForTimeout(3500)
  ok('PDF gerado', fs.existsSync(OUT + '/proposta.pdf') && fs.statSync(OUT + '/proposta.pdf').size > 5000)

  // fluxo
  await tool.getByRole('button', { name: 'Todas' }).click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/2b-lista.png' })
  ok(
    'na lista, o rascunho está pronto para enviar',
    /Rascunhos[\s\S]*Pronta para enviar/.test(await tool.innerText()),
  )
  await tool.getByRole('button', { name: 'Marcar enviada' }).click()
  await page.waitForTimeout(200)
  ok(
    'passa para "esperando resposta"',
    /Esperando resposta[\s\S]*Vence em 30 dias/.test(await tool.innerText()),
  )
  await tool.getByRole('button', { name: 'Aprovou' }).click()
  await page.waitForTimeout(300)
  await page.locator('dialog[open] button:has-text("Aprovou")').click()
  await page.waitForTimeout(3500)
  const saved = JSON.parse(fs.readFileSync(file, 'utf8')).proposals[0]
  ok(
    'aprovada e com cópia do PDF na biblioteca',
    saved.status === 'approved' && fs.existsSync(path.join(root, 'Propostas', saved.approvedPdf)),
    saved.approvedPdf,
  )
  await tool.getByRole('button', { name: /^Portal do cooperado/ }).click()
  ok('aprovada trava a edição', await tool.getByLabel('Título', { exact: true }).isDisabled())
  await page.getByRole('button', { name: 'Criar projeto nas Horas' }).click()
  await page.waitForTimeout(800)
  const hours = JSON.parse(fs.readFileSync(path.join(root, 'Horas/horas.json'), 'utf8'))
  ok(
    'criou o projeto nas Horas por R$ 160/h',
    hours.projects.some(
      (p) => p.name.startsWith('Portal do cooperado') && p.hourlyRate === 160 && p.client === 'Acme Rio',
    ),
  )
  await page.screenshot({ path: OUT + '/3-aprovada.png' })
  // as horas da proposta viram o orçamento do projeto nas Horas
  await nav(page, 'Horas')
  await page.waitForTimeout(900)
  const horas = await page.locator('div[data-tool="hours"]').innerText()
  ok(
    'Horas mostra as horas orçadas da proposta',
    /0 h de 240 h orçadas/.test(horas) && /da proposta aprovada/.test(horas),
  )
  await page.screenshot({ path: OUT + '/3b-orcado.png' })
  await nav(page, 'Propostas')
  await page.waitForTimeout(500)
  // por etapa + duplicar
  await tool.getByRole('button', { name: 'Todas' }).click()
  await tool.getByText('0 de 240 h').waitFor()
  ok('a aprovada mostra as horas gastas no projeto', true)
  await tool.getByRole('button', { name: /^Portal do cooperado/ }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Duplicar como nova' }).click()
  await page.waitForTimeout(300)
  await page.locator(T + '[role="radio"]:has-text("Por etapa")').click()
  const v = page.getByLabel('Valor da etapa 1')
  await v.fill('5.000,50')
  await v.blur()
  await page.waitForTimeout(900)
  const all = JSON.parse(fs.readFileSync(file, 'utf8')).proposals
  ok(
    'duplicada: rascunho, número novo, valor por etapa',
    all.length === 2 &&
      all[0].status === 'draft' &&
      all[0].number !== all[1].number &&
      all[0].steps[0].amount === 5000.5,
    all.map((p) => p.number).join(','),
  )
  await app.close()

  app = await launch()
  page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.waitForTimeout(1500)
  await nav(page, 'Propostas')
  await page.waitForTimeout(600)
  ok(
    'reabrindo: as 2 propostas estão na lista',
    (await page.locator(T + 'li button:has-text("Acme Rio")').count()) === 2,
  )

  // As outras situações, com datas de verdade, nos dois temas
  await page.evaluate(async () => {
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10)
    const step = { id: 's', title: 'Etapa', description: '', hours: 100, amount: null }
    const base = { billing: 'hourly', hourlyRate: 264, steps: [step], issuedAt: day(-27) }
    const file = await window.api.proposals.load()
    await window.api.proposals.save({
      version: 1,
      proposals: [
        ...file.proposals,
        {
          ...base,
          id: 'x1',
          number: '2026-013',
          title: 'Aplicativo de vistorias',
          client: 'Horus',
          status: 'sent',
          validUntil: day(3),
        },
        {
          ...base,
          id: 'x2',
          number: '2026-012',
          title: 'Site',
          client: 'Souza',
          status: 'sent',
          validUntil: day(-9),
        },
        {
          ...base,
          id: 'x3',
          number: '2026-010',
          title: '',
          client: 'Souza',
          status: 'draft',
          hourlyRate: 96,
        },
      ],
    })
  })
  await page.reload()
  await page.waitForTimeout(1500)
  const list = page.locator('div[data-tool="proposals"]')
  ok(
    'a que vence logo é avisada',
    await list.getByText('Vence em 3 dias').evaluate((e) => /warn/.test(e.className)),
  )
  ok('diz o que falta no rascunho', (await list.getByText('Falta o título').count()) === 1)
  await list.getByRole('button', { name: /1 encerrada/ }).click()
  await list.getByRole('button', { name: 'Renovar por 30 dias' }).click()
  await page.waitForTimeout(200)
  ok(
    'vencida renovada volta a esperar resposta',
    (await list.getByRole('button', { name: 'Aprovou' }).count()) === 2,
  )
  await page.screenshot({ path: OUT + '/5-lista.png' })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'papel'))
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/6-lista-papel.png' })
  await list.getByRole('button', { name: /^Aplicativo de vistorias/ }).click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/7-folha-papel.png' })
  await page.evaluate(() => (document.documentElement.dataset.theme = 'grafite'))

  // ---------- Utilitários
  await nav(page, 'Código')
  await page.waitForTimeout(400)
  const C = 'div[data-tool="code"] '
  await page.locator(C + '[role="tab"]:has-text("Utilitários")').click()
  await page.waitForTimeout(300)
  const pw1 = await page.locator(C + 'output').innerText()
  ok('senha de 24 caracteres', pw1.length === 24, pw1.length + '')
  await page.getByRole('button', { name: 'Gerar outra' }).click()
  await page.waitForTimeout(150)
  ok('gerar outra muda a senha', (await page.locator(C + 'output').innerText()) !== pw1)
  await page.screenshot({ path: OUT + '/4-senha.png' })
  await page.locator(C + '[aria-label="Tamanho da senha"] [role="radio"]:has-text("48")').click()
  await page.locator(C + 'label:has-text("Símbolos (") ').click()
  await page.waitForTimeout(150)
  const pw2 = await page.locator(C + 'output').innerText()
  ok('48 sem símbolos', pw2.length === 48 && /^[A-Za-z0-9]+$/.test(pw2))
  await page.locator(C + '[role="radio"]:has-text("Frase-senha")').click()
  await page.waitForTimeout(150)
  ok(
    'frase-senha com 6 palavras e número',
    /^([a-z]+|\d{2})(-([a-z]+|\d{2})){6}$/.test(await page.locator(C + 'output').innerText()),
    await page.locator(C + 'output').innerText(),
  )
  const kv = fs
    .readdirSync(path.join(home, 'AppData'), { recursive: true })
    .filter((f) => /\.json$/.test(String(f)))
    .map((f) => fs.readFileSync(path.join(home, 'AppData', String(f)), 'utf8'))
    .join('\n')
  ok('senha não foi para nenhum arquivo do app', !kv.includes(pw1) && !kv.includes(pw2))
  for (const [name, fn] of [
    [
      'JWT',
      async () => {
        await page
          .getByLabel('Token JWT')
          .fill('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJqb2FvIiwiZXhwIjoxODAwMDAwMDAwfQ.x')
        await page.waitForTimeout(150)
        return (await page.locator(C).innerText()).includes('"sub": "joao"')
      },
    ],
    [
      'Base64',
      async () => {
        await page.getByLabel('Texto de entrada').fill('ação')
        await page.waitForTimeout(150)
        return (await page.locator(C).innerText()).includes('YcOnw6Nv')
      },
    ],
    ['Cron', async () => (await page.locator(C).innerText()).includes('Às 09:00, de segunda a sexta.')],
    [
      'Hash',
      async () => {
        await page.getByLabel('Texto', { exact: true }).fill('abc')
        await page.waitForTimeout(300)
        return (await page.locator(C).innerText()).includes('ba7816bf8f01cfea')
      },
    ],
    ['Regex', async () => (await page.locator(C).innerText()).includes('2 resultado(s)')],
    [
      'Timestamp',
      async () => {
        await page.getByLabel('Data ou timestamp').fill('1700000000')
        await page.waitForTimeout(150)
        return (await page.locator(C).innerText()).includes('2023-11-14T22:13:20.000Z')
      },
    ],
    ['UUID', async () => (await page.locator(C + 'button[title="Copiar"]').count()) === 5],
    [
      'Comparar .env',
      async () => {
        await page.getByLabel('.env A').fill('A=1\nB=2')
        await page.getByLabel('.env B').fill('B=3\nC=4')
        await page.waitForTimeout(150)
        const t = await page
          .locator(C + '.max-w-\\[860px\\] > div')
          .last()
          .innerText()
        return t.includes('Só no primeiro') && !/[1234]\b.*=/.test(t)
      },
    ],
  ]) {
    await page.locator(C + `nav[aria-label="Utilitários"] button:has-text("${name}")`).click()
    await page.waitForTimeout(200)
    ok('utilitário ' + name, await fn())
  }
  await page.locator(C + '[role="tab"]:has-text("Editor")').click()
  await page.waitForTimeout(200)
  ok('volta ao editor', (await page.locator(C + '.cm-content').count()) >= 1)
  console.log('erros:', JSON.stringify(errors.slice(0, 5)))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message.slice(0, 600))
  process.exit(1)
})
