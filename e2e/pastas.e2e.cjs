// Notas e Docs: a pasta abre no lugar, com o conteúdo dentro; arrastar move os arquivos de verdade.
const fs = require('node:fs')
const path = require('node:path')
const { _electron, ARGS, ELECTRON, testEnv, tempHome, out } = require('./lib.cjs')
const OUT = out('pastas')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)

;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(tempHome()) })
  await app.evaluate(({ shell }) => {
    // A lixeira de verdade não existe no teste: apagar serve.
    shell.trashItem = async (p) => process.getBuiltinModule('node:fs').rmSync(p, { recursive: true })
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  const put = (rel, text) => {
    const file = path.join(root, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  const has = (rel) => fs.existsSync(path.join(root, rel))
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')
  put('Notas/Coopanest/Seeds/Seed de cooperados.md', '# Seed\n\nLista de teste.')
  put('Notas/Coopanest/Reunião de alinhamento.md', '# Reunião\n\nPauta.')
  put(
    'Notas/Devops/Checklist de deploy.md',
    '---\ntags: [deploy]\n---\n# Deploy\n\n- [ ] Migrações testadas\n',
  )
  put('Notas/Devops/Renovar o certificado.md', '# Certificado\n\nVence em março.')
  put('Notas/Devops/fila.sql', 'select 1')
  put('Notas/Solta.md', 'Sem pasta.')
  fs.mkdirSync(path.join(root, 'Notas/Teste'))
  put('Docs/Coopanest/Acesso efs.md', '---\ntipo: RUNBOOK\nstatus: Draft\n---\n# Acesso\n\nComo montar.')
  put('Docs/Coopanest/Security group duplicado.md', '---\ntipo: RFC\nstatus: Review\n---\n# SG\n')
  put('Docs/Coopanest/anexos/tela.png', 'x')
  put('Docs/Horus/Migração.md', '---\ntipo: ADR\nstatus: Approved\n---\n# Migração\n')

  const nav = (n) =>
    page
      .locator('nav[aria-label="Navegação"] button')
      .filter({ hasText: new RegExp('^' + n) })
      .click()
  await nav('Notas')
  const notes = page.locator('[data-tool="notes"]')
  const tree = notes.getByRole('tree', { name: 'Pastas' })
  const row = (t, name) => t.getByRole('button', { name, exact: false }).first()
  await row(tree, 'Devops').waitFor()
  ok('começa com as pastas fechadas', (await tree.getByText('Checklist de deploy').count()) === 0)
  await row(tree, 'Devops').click()
  await tree.getByText('Checklist de deploy').waitFor()
  ok('a pasta abre no lugar, com as notas dentro', (await tree.getByText('fila.sql').count()) === 1)
  ok('sem a segunda coluna', (await notes.getByRole('separator').count()) <= 2)
  await row(tree, 'Teste').click()
  ok('pasta vazia avisa', (await tree.getByText('Pasta vazia').count()) === 1)
  await row(tree, 'Checklist de deploy').click()
  await notes.getByLabel('Nome da nota').waitFor()
  await page.waitForTimeout(400)
  await page.screenshot({ path: OUT + '/1-notas.png' })
  ok(
    'o caminho aparece em cima',
    /Devops\s*\/\s*Checklist/.test((await notes.locator('header').first().innerText()).replace(/\n/g, ' ')),
  )

  // Digita e arrasta antes de salvar: nada se perde nem volta para a pasta antiga
  await notes.locator('.cm-content').first().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type('texto recente')
  await row(tree, 'Checklist de deploy').dragTo(row(tree, 'Teste'))
  await page.getByText('Checklist de deploy foi para Teste').waitFor()
  await page.waitForTimeout(900)
  ok(
    'arrastar move o arquivo com o texto que ainda não estava salvo',
    !has('Notas/Devops/Checklist de deploy.md') &&
      read('Notas/Teste/Checklist de deploy.md').includes('texto recente'),
  )
  await notes.locator('.cm-content').first().click()
  await page.keyboard.press('Control+End')
  await page.keyboard.type(' e mais')
  await page.waitForTimeout(900)
  ok(
    'continua editando no lugar novo',
    read('Notas/Teste/Checklist de deploy.md').includes('e mais') &&
      !has('Notas/Devops/Checklist de deploy.md'),
  )
  await page.getByRole('button', { name: 'Desfazer' }).click()
  await page.waitForTimeout(700)
  ok(
    'desfazer devolve',
    has('Notas/Devops/Checklist de deploy.md') && !has('Notas/Teste/Checklist de deploy.md'),
  )

  // Mover sem arrastar, e uma pasta para dentro da outra
  await row(tree, 'Renovar o certificado').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Mover para…' }).click()
  ok(
    'não oferece a pasta onde já está',
    (await page.getByRole('menuitem', { name: 'Devops', exact: true }).count()) === 0,
  )
  await page.getByRole('menuitem', { name: 'Coopanest / Seeds' }).click()
  await page.waitForTimeout(600)
  ok('move pelo menu', has('Notas/Coopanest/Seeds/Renovar o certificado.md'))
  await row(tree, 'Teste').dragTo(row(tree, 'Coopanest'))
  await page.waitForTimeout(600)
  ok('pasta vai para dentro de pasta', has('Notas/Coopanest/Teste'))

  // Criar, renomear, busca, recentes
  await row(tree, 'Coopanest').hover()
  await tree.getByRole('button', { name: 'Nova nota em Coopanest' }).click()
  await page.waitForTimeout(700)
  ok('nova nota nasce na pasta', has('Notas/Coopanest/Nova nota.md'))
  await tree.getByText('Nova nota', { exact: true }).click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Renomear' }).click()
  const dialog = page.getByRole('dialog')
  ok('renomear não mostra a extensão', (await dialog.getByRole('textbox').inputValue()) === 'Nova nota')
  await dialog.getByRole('textbox').fill('Ambientes')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await page.waitForTimeout(600)
  ok('e a extensão continua', has('Notas/Coopanest/Ambientes.md'))
  await notes.getByLabel('Buscar nas notas').fill('vence em março')
  await page.waitForTimeout(300)
  ok(
    'a busca lê o texto e abre a pasta do resultado',
    (await tree.getByText('Renovar o certificado').count()) === 1 &&
      (await tree.getByText('Devops').count()) === 0,
  )
  await page.screenshot({ path: OUT + '/2-busca.png' })
  await notes.getByLabel('Buscar nas notas').fill('')
  await notes.getByRole('button', { name: 'Recentes' }).click()
  ok(
    'recentes junta tudo',
    (await notes.getByRole('list', { name: 'Notas recentes' }).locator('li').count()) === 7,
  )
  await page.screenshot({ path: OUT + '/3-recentes.png' })
  await notes.getByRole('button', { name: 'Pastas', exact: true }).click()
  // Excluir a pasta da nota aberta fecha a nota e ela não volta
  await row(tree, 'Coopanest').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Excluir' }).click()
  await dialog.getByRole('button', { name: 'Excluir' }).click()
  await notes.getByText('Nenhuma nota aberta').waitFor()
  await page.waitForTimeout(900)
  ok('excluir a pasta fecha a nota e nada volta', !has('Notas/Coopanest'))

  // Docs
  await nav('Docs')
  const docs = page.locator('[data-tool="docs"]')
  const dtree = docs.getByRole('tree', { name: 'Documentos' })
  await row(dtree, 'Coopanest').click()
  await row(dtree, 'Acesso efs').click()
  await page.waitForTimeout(500)
  ok('anexos não aparecem como pasta', (await dtree.getByText('anexos').count()) === 0)
  ok(
    'a situação vem escrita, menos em rascunho',
    (await dtree.getByText('Em revisão').count()) === 1 && (await dtree.getByText('Rascunho').count()) === 0,
  )
  await page.screenshot({ path: OUT + '/4-docs.png' })
  await docs.getByLabel('Filtrar por status').selectOption('Approved')
  ok(
    'o filtro mostra só as pastas com resultado',
    (await dtree.getByText('Migração').count()) === 1 && (await dtree.getByText('Coopanest').count()) === 0,
  )
  await docs.getByLabel('Filtrar por status').selectOption('')
  await row(dtree, 'Acesso efs').dragTo(row(dtree, 'Horus'))
  await page.waitForTimeout(700)
  ok('documento muda de pasta', has('Docs/Horus/Acesso efs.md') && !has('Docs/Coopanest/Acesso efs.md'))
  await row(dtree, 'Horus').hover()
  await dtree.getByRole('button', { name: 'Novo documento em Horus' }).click()
  ok(
    'novo documento já vem com a pasta',
    (await page.getByLabel('Pasta (escolha ou digite uma nova)').inputValue()) === 'Horus',
  )
  await page.keyboard.press('Escape')
  await page.evaluate(() => (document.documentElement.dataset.theme = 'papel'))
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/5-docs-papel.png' })
  await nav('Notas')
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/6-notas-papel.png' })
  await nav('Código')
  await page.waitForTimeout(600)
  await page.screenshot({ path: OUT + '/7-codigo.png' })

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
