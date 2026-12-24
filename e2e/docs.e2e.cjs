const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('docs')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
;(async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
  // Pasta antiga do Tech Lead Docs
  const legacy = path.join(home, 'TechLeadDocs')
  fs.mkdirSync(path.join(legacy, 'Acme'), { recursive: true })
  fs.mkdirSync(path.join(legacy, '.attachments', 'doc_1'), { recursive: true })
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAEAAAAAgCAYAAACinX6EAAAAMElEQVR42u3PMQEAAAgDoK1/aM3g4QcJaCbvKgICAgICAgICAgICAgICAgICAgIClwWQ6QABrE2uJAAAAABJRU5ErkJggg==',
    'base64',
  )
  fs.writeFileSync(path.join(legacy, '.attachments', 'doc_1', 'tela 1.png'), png)
  fs.writeFileSync(
    path.join(legacy, 'Acme', 'doc_1.json'),
    JSON.stringify({
      id: 'doc_1',
      type: 'POSTMORTEM',
      title: 'Queda do portal em 02/12',
      author: 'João',
      tags: ['portal', 'incidente'],
      status: 'Review',
      content:
        '# Postmortem\n\n## Resumo\n\nO portal caiu.\n\n![tela](attachment://tela 1.png)\n\n```mermaid\nflowchart LR\n  A[Gateway] --> B[Fila] --> C[Processador]\n```\n',
      createdAt: '2026-12-02T12:00:00.000Z',
    }),
  )
  fs.writeFileSync(
    path.join(legacy, 'doc_2.json'),
    JSON.stringify({
      id: 'doc_2',
      type: 'NOTE',
      title: 'Checklist de code review',
      author: 'João',
      tags: [],
      status: 'Draft',
      content: '# Checklist\n\n- [ ] testes\n',
      createdAt: '2026-11-02T12:00:00.000Z',
    }),
  )

  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  await app.evaluate(({ dialog, shell }, legacy) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [legacy] })
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: globalThis.__target })
    shell.openPath = async () => ''
    shell.showItemInFolder = () => {}
  }, legacy)
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  await page.locator('nav[aria-label="Navegação"] button').filter({ hasText: /^Docs/ }).first().click()
  await page.waitForTimeout(500)
  ok('abre pelo menu', (await page.locator('h1:visible', { hasText: 'Docs' }).count()) === 1)
  await page.screenshot({ path: OUT + '/1-vazio.png' })

  // Importar
  await page.getByRole('button', { name: 'Importar do Tech Lead Docs' }).click()
  await page.waitForTimeout(900)
  const imported = fs.existsSync(path.join(root, 'Docs/Acme/Queda do portal em 02-12.md'))
  ok(
    'importou documento na pasta',
    imported,
    fs.readdirSync(path.join(root, 'Docs'), { recursive: true }).join(' | '),
  )
  ok('copiou anexo', fs.existsSync(path.join(root, 'Docs/Acme/anexos/tela 1.png')))
  ok('origem intacta', fs.readdirSync(legacy, { recursive: true }).length === 6)

  // Novo documento ADR
  await page.getByRole('button', { name: 'Novo documento' }).first().click()
  await page.waitForTimeout(500)
  await page.screenshot({ path: OUT + '/2-novo.png' })
  await page.getByPlaceholder('Ex.: Fila SQS').fill('Fila SQS para o processador')
  await page.getByLabel('Pasta (escolha ou digite uma nova)').fill('Acme')
  await page.getByLabel('Autor').fill('João')
  await page.getByRole('button', { name: 'Criar ADR' }).click()
  await page.waitForTimeout(1200)
  const adr = path.join(root, 'Docs/Acme/Fila SQS para o processador.md')
  ok(
    'criou o ADR com cabeçalho',
    fs.existsSync(adr) &&
      /^---\ntipo: ADR\nstatus: Draft\nautor: João\ncriado: \d{4}-\d\d-\d\d\n---\n# ADR: Fila SQS/.test(
        fs.readFileSync(adr, 'utf8'),
      ),
  )
  await page.screenshot({ path: OUT + '/3-editar.png' })
  const label = await page.locator('button[aria-haspopup="dialog"]:visible').first().textContent()
  ok('estrutura começa em 0', /Estrutura 0 de \d+/.test(label), label)

  // Preenche o Contexto pelo editor
  await page.locator('button[aria-haspopup="dialog"]:visible').first().click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/4-estrutura.png' })
  await page.locator('[role="dialog"] button:has-text("Contexto")').first().click()
  await page.waitForTimeout(300)
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('O gateway estoura o tempo limite no fechamento do mes.')
  await page.waitForTimeout(1300)
  const label2 = await page.locator('button[aria-haspopup="dialog"]:visible').first().textContent()
  ok('estrutura conta a seção preenchida', /Estrutura 1 de/.test(label2), label2)
  ok('salvou sozinho', fs.readFileSync(adr, 'utf8').includes('O gateway estoura o tempo limite'))

  // Status
  await page.getByLabel('Status do documento').selectOption('Approved')
  await page.waitForTimeout(1000)
  ok('status gravado no cabeçalho', fs.readFileSync(adr, 'utf8').includes('status: Approved'))

  // Colar imagem
  await page.locator('.cm-content:visible').click()
  await page.keyboard.press('Control+End')
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const dt = new DataTransfer()
    dt.items.add(new File([bytes], 'captura.png', { type: 'image/png' }))
    document
      .querySelector('.cm-content')
      .dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }, png.toString('base64'))
  await page.waitForTimeout(1300)
  ok('imagem colada foi para anexos', fs.existsSync(path.join(root, 'Docs/Acme/anexos/captura.png')))
  ok('markdown da imagem inserido', fs.readFileSync(adr, 'utf8').includes('![captura](anexos/captura.png)'))

  // Lista fechada + foco (fora do texto: nele, Ctrl+B é negrito)
  await page.locator('h1:visible', { hasText: 'Docs' }).click()
  await page.evaluate(() => document.activeElement?.blur())
  await page.keyboard.press('Control+b')
  await page.waitForTimeout(300)
  ok('Ctrl+B esconde a lista', (await page.locator('#docs-search:visible').count()) === 0)
  await page.screenshot({ path: OUT + '/5-sem-lista.png' })
  await page.keyboard.press('Control+Shift+F')
  await page.waitForTimeout(300)
  ok('foco esconde o menu', (await page.locator('h1:visible', { hasText: 'Docs' }).count()) === 0)
  await page.screenshot({ path: OUT + '/6-foco.png' })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  ok('Esc sai do foco', (await page.locator('h1:visible', { hasText: 'Docs' }).count()) === 1)
  await page.keyboard.press('Control+b')
  await page.waitForTimeout(300)

  // Documento importado: leitura com imagem e mermaid
  await page.locator('button:visible:has-text("Queda do portal")').first().click()
  await page.locator('button[aria-pressed]:visible:has-text("Leitura")').click()
  await page.waitForTimeout(3500)
  ok('leitura mostra a imagem', (await page.locator('.doc-read img[src^="data:image/png"]').count()) === 1)
  ok('leitura desenha o mermaid', (await page.locator('.doc-read .wiki-mermaid svg').count()) === 1)
  await page.screenshot({ path: OUT + '/7-leitura.png' })
  await page.locator('button[aria-pressed]:visible:has-text("Lado a lado")').click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: OUT + '/8-lado.png' })
  await page.locator('button[aria-haspopup="dialog"]:visible:has-text("Detalhes")').click()
  await page.waitForTimeout(300)
  await page.screenshot({ path: OUT + '/9-detalhes.png' })
  await page.keyboard.press('Escape')
  await page.locator('button[aria-haspopup="dialog"]:visible:has-text("Anexos")').click()
  await page.waitForTimeout(600)
  await page.screenshot({ path: OUT + '/10-anexos.png' })
  await page.keyboard.press('Escape')

  // PDF
  const target = OUT + '/postmortem.pdf'
  await app.evaluate((_e, t) => {
    globalThis.__target = t
  }, target)
  await page.getByRole('button', { name: 'Exportar' }).click()
  await page.locator('text=PDF (com capa)').click()
  await page.waitForTimeout(5000)
  ok(
    'PDF gerado',
    fs.existsSync(target) && fs.statSync(target).size > 5000,
    fs.existsSync(target) ? fs.statSync(target).size + ' bytes' : '',
  )

  // Importar de novo não duplica
  const r = await page.evaluate(() => window.api.docs.importLegacy())
  ok('importar de novo não duplica', r.imported === 0 && r.skipped === 2, JSON.stringify(r))
  await page.locator('button[aria-pressed]:visible:has-text("Editar")').click()
  console.log('erros:', JSON.stringify(errors.slice(0, 6)))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
