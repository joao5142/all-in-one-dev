// Wiki perto do Obsidian: bloco de código, copiar, menu do botão direito e imagem colada.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('wiki')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-wiki-'))
const JSON_CODE =
  '"preview": { "distribution": "internal", "ok": true },\n"production": { "autoIncrement": true }'
const NOTE = `# Build

Setar no **eas.json**:

\`\`\`json
${JSON_CODE}
\`\`\`

\`\`\`python
def main():  # comentário
    return "ok"
\`\`\`

> [!warning] Cuidado
> Rode o prebuild antes

- [ ] Cadastrar as variáveis

Fim.
`
;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewportSize({ width: 1360, height: 900 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.waitForTimeout(400)
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  // Um cofre do Obsidian que guarda as imagens em "Images"
  fs.mkdirSync(path.join(root, 'Wiki/dev/Images'), { recursive: true })
  fs.mkdirSync(path.join(root, 'Wiki/dev/Mobile'), { recursive: true })
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') // prettier-ignore
  fs.writeFileSync(path.join(root, 'Wiki/dev/Images/Pasted image 1.png'), png)
  const file = path.join(root, 'Wiki/dev/Mobile/Build.md')
  fs.writeFileSync(file, NOTE)
  const images = () => fs.readdirSync(path.join(root, 'Wiki/dev/Images')).filter((f) => f !== 'Pasted image 1.png') // prettier-ignore

  await page.reload()
  await page.waitForTimeout(800)
  await page.evaluate(() => (location.hash = ''))
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Buscar', exact: true }).fill('Build')
  await page.getByRole('option', { name: /Build\.md/ }).click()
  const wiki = page.locator('div[data-tool="wiki"]')
  await wiki.locator('article pre').first().waitFor()
  await page.waitForTimeout(500)
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText())
  const screenshot = () =>
    page.evaluate(async () => {
      const canvas = new OffscreenCanvas(240, 80)
      const ctx = canvas.getContext('2d')
      ctx.fillStyle = '#4338ca'
      ctx.fillRect(0, 0, 240, 80)
      const blob = await canvas.convertToBlob({ type: 'image/png' })
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
    })
  const menu = (name) => page.getByRole('menuitem', { name, exact: true })

  // ---------- Leitura
  const bar = wiki.locator('article .code-bar')
  ok('o bloco diz a linguagem', (await bar.first().innerText()).trim() === 'json')
  await bar.first().getByRole('button', { name: 'Copiar o código' }).click()
  ok('o botão copia o código exato', (await clipboard()) === JSON_CODE, JSON.stringify(await clipboard()))
  ok('python tem cores', (await wiki.locator('article .language-python .tok-keyword').count()) >= 2)
  ok('destaque pintado pelo tipo', (await wiki.locator('article blockquote [data-callout="warn"]').innerText()) === 'Cuidado') // prettier-ignore
  await page.screenshot({ path: OUT + '/1-leitura.png' })
  await wiki.locator('article li').first().selectText()
  await wiki.locator('article li').first().click({ button: 'right' })
  await menu('Copiar Ctrl+C').click()
  ok('dá para copiar o texto de uma tarefa', /Cadastrar as variáveis/.test(await clipboard()), await clipboard()) // prettier-ignore

  // Print colado em Leitura: vai para o fim da nota
  await screenshot()
  await page.evaluate(() => getSelection().removeAllRanges())
  await page.keyboard.press('Control+v')
  await wiki.locator('article img').waitFor()
  await page.waitForTimeout(900)
  ok('print colado em Leitura entra no fim da nota', /Fim\.\n\n!\[\[Pasted image \d{14}\.png\]\]\n$/.test(fs.readFileSync(file, 'utf8'))) // prettier-ignore
  ok('gravado na pasta de imagens que o cofre já usa', images().length === 1, images().join())
  ok('e aparece', await wiki.locator('article img').evaluate((i) => i.decode().then(() => i.naturalWidth === 240))) // prettier-ignore

  // ---------- Editar
  await wiki.getByRole('button', { name: 'Editar', exact: true }).click()
  const editor = wiki.locator('.cm-content')
  await editor.waitFor()
  await page.waitForTimeout(500)
  ok('código com cores no Editar', (await editor.locator('.cm-lp-codeblock span[class*="ͼ"]').count()) > 6)
  ok('sem as crases à mostra', !/```/.test(await editor.innerText()))
  await page.screenshot({ path: OUT + '/2-editar.png' })
  await editor.locator('.code-bar').first().getByRole('button').click()
  ok('copiar também no Editar', (await clipboard()) === JSON_CODE)

  // Print colado no cursor, sem clicar antes em lugar nenhum além do texto
  await screenshot()
  await editor.getByText('Fim.').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(1100) // outro segundo: outro nome
  await page.keyboard.press('Control+v')
  await page.waitForTimeout(900)
  ok(
    'print colado no Editar',
    images().length === 2 && /Fim\.\n!\[\[Pasted/.test(fs.readFileSync(file, 'utf8')),
  )
  ok('a imagem aparece na hora', (await editor.locator('.cm-lp-image img[src^="data:"]').count()) === 2)

  // Os símbolos só abrem no trecho clicado, e só ao soltar o mouse
  const symbols = () => editor.locator('.cm-lp-symbol').allInnerTexts()
  await editor.getByText('Fim.').click()
  ok('longe do negrito, sem símbolos', (await symbols()).length === 0, (await symbols()).join())
  await editor.getByText('Setar no').click({ position: { x: 12, y: 8 } })
  ok('na mesma linha, o negrito continua formatado', (await symbols()).length === 0, (await symbols()).join())
  const bold = await editor.getByText('eas.json').boundingBox()
  await page.mouse.move(bold.x + 20, bold.y + 8)
  await page.mouse.down()
  await page.waitForTimeout(150)
  ok('nada se mexe com o mouse apertado', (await symbols()).length === 0 && (await editor.getByText('eas.json').boundingBox()).x === bold.x) // prettier-ignore
  await page.mouse.up()
  await page.waitForTimeout(250)
  ok('ao soltar, os asteriscos aparecem', (await symbols()).join() === '**,**', (await symbols()).join())
  await page.evaluate(() => {
    window.__anim = 0
    document.addEventListener('animationstart', (e) => e.animationName === 'symbol-in' && window.__anim++)
  })
  await page.keyboard.type('ab')
  await page.keyboard.press('Backspace')
  await page.keyboard.press('Backspace')
  await page.waitForTimeout(200)
  ok('digitar não pisca', (await page.evaluate(() => window.__anim)) === 0)
  await editor.getByText('Cadastrar').click()
  ok('escrever na tarefa mantém a caixa', (await editor.locator('.cm-lp-task').count()) === 1)

  // A seleção acompanha o texto: não passa da caixa do código
  await editor.locator('.cm-lp-codeblock').nth(1).click()
  await page.keyboard.press('Control+a')
  const painted = await page.evaluate(() => {
    const box = document.querySelector('.cm-lp-codeblock').getBoundingClientRect()
    return {
      layer: document.querySelectorAll('div[data-tool="wiki"] .cm-selectionBackground').length,
      out: [...getSelection().getRangeAt(0).getClientRects()].filter((r) => r.right > box.right + 1).length,
    }
  })
  ok('a seleção não sai da caixa', painted.layer === 0 && painted.out === 0, JSON.stringify(painted))

  // A pasta de imagens mostra as imagens, e uma delas abre
  await wiki.getByRole('button', { name: 'Images', exact: true }).click()
  const row = wiki.getByRole('treeitem').getByRole('button', { name: 'Pasted image 1.png' })
  await row.click()
  const dialog = page.getByRole('dialog', { name: 'Pasted image 1.png' })
  await dialog.locator('img').waitFor()
  await page.screenshot({ path: OUT + '/5-imagem.png' })
  await dialog.getByRole('button', { name: 'Fechar' }).click()
  ok('a lista mostra as imagens e abre uma', (await dialog.count()) === 0)

  // Menu do botão direito, com submenu
  await editor.getByText('Setar no').dblclick({ position: { x: 12, y: 8 } })
  await editor.getByText('Setar no').click({ button: 'right', position: { x: 12, y: 8 } })
  await menu('Formatar').hover()
  await menu('Negrito Ctrl+B').waitFor()
  await page.screenshot({ path: OUT + '/3-menu.png' })
  await menu('Negrito Ctrl+B').click()
  await page.waitForTimeout(900)
  ok('negrito pelo menu', /\*\*Setar\*\* no/.test(fs.readFileSync(file, 'utf8')), fs.readFileSync(file, 'utf8').slice(0, 60)) // prettier-ignore
  await page.keyboard.press('Control+b')
  await page.waitForTimeout(900)
  ok('Ctrl+B tira, e as pastas continuam', /\n\nSetar no/.test(fs.readFileSync(file, 'utf8')) && (await wiki.locator('#wiki-search').isVisible())) // prettier-ignore
  await editor.getByText('Setar no').click({ button: 'right', position: { x: 12, y: 8 } })
  await menu('Parágrafo').press('ArrowRight')
  await menu('Título 2').click()
  await page.waitForTimeout(900)
  ok('título pelo menu, com o teclado', /\n\n## Setar no/.test(fs.readFileSync(file, 'utf8')))
  await editor.getByText('Fim.').click()
  await page.keyboard.press('End')
  await editor.getByText('Fim.').click({ button: 'right' })
  await menu('Inserir').hover()
  await menu('Bloco de código').click()
  await page.keyboard.type('npm start')
  await page.waitForTimeout(900)
  ok('insere bloco de código', /\n\n```\n(Fim\.)?npm start\n```\n/.test(fs.readFileSync(file, 'utf8')))

  // ---------- Notas: o mesmo print
  await page.evaluate(() => window.api.library.create('notas', 'Dev', 'Print.md', 'file', '# Print\n'))
  await page.keyboard.press('Control+k')
  await page.getByRole('textbox', { name: 'Buscar', exact: true }).fill('Print.md')
  await page.getByRole('option', { name: /Print\.md/ }).click()
  const notes = page.locator('div[data-tool="notes"]')
  await notes.getByRole('textbox', { name: 'Conteúdo da nota' }).click()
  await page.keyboard.press('Control+End')
  await screenshot()
  await page.keyboard.press('Control+v')
  await page.waitForTimeout(1300)
  const note = fs.readFileSync(path.join(root, 'Notas/Dev/Print.md'), 'utf8')
  ok('Notas: print colado', /!\[Pasted image \d{14}\]\(<anexos\/Pasted image \d{14}\.png>\)/.test(note), note)
  ok('Notas: aparece no texto', (await notes.locator('.cm-lp-image img[src^="data:"]').count()) === 1)
  ok('Notas: a pasta de anexos não polui a lista', (await notes.getByText('anexos', { exact: true }).count()) === 0) // prettier-ignore
  await page.screenshot({ path: OUT + '/4-notas.png' })

  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
