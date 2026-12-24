// Snippets: cor por tipo (pelo código), categorias como filtro, cartões sem buracos.
const { _electron, ARGS, ELECTRON, testEnv, tempHome, out } = require('./lib.cjs')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('snippets')
const S = [
  ['Variáveis no GitHub', 'git', 'gh variable set LOG_LEVEL -e develop -b "info"\ngh secret set NOME_SECRET -b "valor"', ''],
  ['Tabelas e data de criação', 'banco', "SELECT table_name, create_time\nFROM information_schema.tables\nWHERE table_schema = 'loja'\nORDER BY create_time DESC;", 'Das mais novas para as mais antigas.'],
  ['Erros do portal', 'coopanest', 'fields @timestamp, @message\n| filter @message like /anexos/\n| filter @message not like /portal/\n| sort @timestamp desc\n| limit 50', 'Troque a rota.'],
  ['Contratos', 'sql,coopanest', 'SELECT * FROM contratos WHERE id = 1', ''],
  ['Firewall', 'windows', 'Get-NetFirewallProfile | Select-Object Name, Enabled', ''],
  ['Instalar tudo', 'linux', Array.from({ length: 24 }, (_, i) => `sudo apt install pacote-${i}`).join('\n'), ''],
] // prettier-ignore
;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(tempHome()) })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewportSize({ width: 1440, height: 940 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const custom = S.map(([title, category, code, desc], i) => ({ id: 'snip-' + i, title, category, code, desc, custom: true })) // prettier-ignore
  await page.evaluate((s) => window.api.kv.set('snippets', s), JSON.stringify({ state: { custom, hiddenBuiltins: [] }, version: 1 })) // prettier-ignore
  await page.reload()
  await page.waitForTimeout(700)
  await page.locator('nav[aria-label="Navegação"] button[data-tool="code"]').click()
  const code = page.locator('div[data-tool="code"]')
  await code.getByRole('tab', { name: 'Snippets' }).click()
  const cards = code.locator('article')
  const card = (title) => cards.filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await cards.first().waitFor()
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/1-escuro.png' })
  const total = await cards.count()
  const cls = async (title) => /snip-(\w+)/.exec(await card(title).getAttribute('class'))[1]
  ok('o tipo sai do código', [await cls('Variáveis no GitHub'), await cls('Tabelas e data de criação'), await cls('Erros do portal'), await cls('Firewall')].join() === 'git,sql,aws,shell') // prettier-ignore
  ok('marca o que é para trocar', (await card('Variáveis no GitHub').locator('.tok-fill').allInnerTexts()).join() === 'NOME_SECRET,"valor"') // prettier-ignore
  const holes = await cards.evaluateAll((all) => {
    const by = {}
    for (const a of all) { const r = a.getBoundingClientRect(); (by[Math.round(r.left)] ??= []).push(r) } // prettier-ignore
    const cols = Object.values(by)
    return { columns: cols.length, gap: Math.max(...cols.flatMap((c) => c.slice(1).map((r, i) => Math.round(r.top - c[i].bottom)))) } // prettier-ignore
  })
  ok('cartões em colunas, sem buracos', holes.columns === 3 && holes.gap === 14, JSON.stringify(holes))

  // Filtros
  await code.getByRole('button', { name: /^coopanest 2$/ }).click()
  ok('suas categorias continuam como filtro', (await cards.count()) === 2)
  await code.getByRole('button', { name: /^SQL \d+$/ }).click()
  ok('filtro por tipo', (await cards.count()) === 5, await cards.count())
  await code.getByRole('button', { name: /^Todos \d+$/ }).click()

  // Longo: começa recolhido
  const long = card('Instalar tudo')
  const short = (await long.boundingBox()).height
  await long.getByRole('button', { name: 'Mostrar as 24 linhas' }).click()
  ok('o longo abre inteiro', (await long.boundingBox()).height > short + 150)

  // Copiar: tudo, mesmo recolhido, e o texto puro
  await long.getByRole('button', { name: 'Mostrar menos' }).click()
  await long.getByRole('button', { name: 'Copiar' }).click()
  ok('copia o código inteiro', (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '') === S[5][2]) // prettier-ignore

  // Editar e excluir só ao passar o mouse; excluir tem volta
  const sql = card('Contratos')
  const shown = () => sql.getByRole('button', { name: 'Excluir' }).evaluate((e) => getComputedStyle(e.parentElement).opacity) // prettier-ignore
  await page.mouse.move(5, 5)
  await page.waitForTimeout(300)
  const before = await shown()
  await sql.hover()
  await page.waitForTimeout(300)
  ok('ações só com o mouse em cima', before === '0' && (await shown()) === '1')
  await sql.getByRole('button', { name: 'Excluir' }).click()
  ok('excluir tira da lista', (await cards.count()) === total - 1)
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await page.waitForTimeout(200)
  ok('Desfazer devolve', (await cards.count()) === total && (await sql.count()) === 1)

  await page.evaluate(() => (document.documentElement.dataset.theme = 'papel'))
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/2-claro.png' })
  await code.getByRole('button', { name: /^Atalhos \d+$/ }).click()
  await page.screenshot({ path: OUT + '/3-atalhos.png' })
  await code.getByRole('button', { name: /^Todos \d+$/ }).click()
  await page.setViewportSize({ width: 960, height: 620 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: OUT + '/4-estreita.png' })
  ok('cabe na janela mínima', await code.evaluate((e) => e.scrollWidth <= e.clientWidth))
  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
