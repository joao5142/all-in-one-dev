// Notas: cada tipo com a cara dele (formatada, texto com cor, código), índice e linha atual.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const OUT = out('notas')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'aio-notas-'))
const MD = `---
tags: [deploy]
---
## Antes de enviar

O binário sobe pelo \`eas submit\`. A loja leva **até dois dias** e depois [a lista](Lista.md).

1. Android
2. iOS

## Checklist

- [ ] Versão nova
- [x] Capturas

\`\`\`bash
eas build --platform all
\`\`\`

> [!warning] Atenção
> Sem a conta, a Apple recusa.
`
const TXT = `Reunião de alinhamento - 22/12

DECISÕES
- Portal novo entra no ar dia 15/01, às 9h
- Orçamento fechado em R$ 4.800,00

Contatos:
Responsável: Marina Costa
E-mail: marina@exemplo.com
Telefone: (11) 5555-0142

Para subir de novo:
docker compose up -d

A Marina pediu para avisar os clientes com dois dias de antecedência.
`
const SQL = `-- ==================
-- Conta de demonstração (let it be)
--   * um usuário fictício;
-- ==================

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ------------------
-- BLOCO 0 - Parâmetros. Único lugar para mexer.
-- ------------------
SET @email = 'demo@exemplo.com';
SET @hoje = CURDATE();
INSERT INTO usuarios (nome, email, ativo) VALUES ('Ana', @email, 1);
`
;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: testEnv(home) })
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.waitForTimeout(400)
  const root = await page.evaluate(async () => (await window.api.library.info()).root)
  const at = (name) => path.join(root, 'Notas', name)
  const read = (name) => fs.readFileSync(at(name), 'utf8')
  fs.writeFileSync(at('Publicar.md'), MD)
  fs.writeFileSync(at('Lista.md'), '# Lista\n')
  fs.writeFileSync(at('Reunião.txt'), TXT)
  fs.writeFileSync(at('Seed.txt'), SQL)
  fs.writeFileSync(at('script.py'), 'def main():\n    return "ok"\n')
  await page.locator('nav[aria-label="Navegação"] button[data-tool="notes"]').click()
  const notes = page.locator('div[data-tool="notes"]')
  const tree = notes.getByRole('tree', { name: 'Pastas' })
  const open = async (name) => {
    await tree.getByRole('button', { name }).first().click()
    await page.waitForTimeout(500)
  }
  const editor = notes.locator('.cm-content')
  const index = notes.getByRole('navigation', { name: 'Nesta nota' })
  const footer = notes.locator('footer')
  const save = () => page.waitForTimeout(900)

  // ---------- Markdown: formatado
  await open('Publicar')
  ok('abre formatada, sem os símbolos', !/##|\*\*|`/.test(await editor.innerText()))
  ok('índice com os títulos', (await index.getByRole('button').allInnerTexts()).join() === 'Antes de enviar,Checklist') // prettier-ignore
  await editor.getByText('até dois dias').click()
  await page.waitForTimeout(250)
  ok('só o trecho clicado abre', (await editor.locator('.cm-lp-symbol').allInnerTexts()).join() === '**,**')
  ok('linha atual sem faixa', (await editor.locator('.cm-line-now').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgba(0, 0, 0, 0)') // prettier-ignore
  await page.screenshot({ path: OUT + '/1-formatada.png' })
  await editor.locator('.cm-lp-task').first().click()
  await save()
  ok('marca a tarefa e guarda as tags', /^---\ntags: \[deploy\]\n---\n## Antes/.test(read('Publicar.md')) && read('Publicar.md').includes('- [x] Versão nova')) // prettier-ignore
  await index.getByRole('button', { name: 'Checklist' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' final')
  await save()
  ok('o índice leva até o título', read('Publicar.md').includes('## Checklist final\n'))
  await notes.getByRole('button', { name: 'Markdown', exact: true }).click()
  await page.waitForTimeout(300)
  ok('modo Markdown mostra tudo', /## Checklist final/.test(await editor.innerText()))
  await notes.getByRole('button', { name: 'Formatado' }).click()
  await editor.getByText('a lista').click({ modifiers: ['Control'] })
  await page.waitForTimeout(500)
  ok('Ctrl+clique abre a outra nota', (await notes.getByLabel('Nome da nota').inputValue()) === 'Lista')
  // Desfazer não traz o texto da nota anterior
  await editor.click()
  await page.keyboard.press('Control+z')
  await save()
  ok('Desfazer não mistura notas', read('Lista.md') === '# Lista\n', JSON.stringify(read('Lista.md')))

  // ---------- Texto comum
  await open('Reunião')
  const count = (cls) => editor.locator(`.cm-nt-${cls}`).count()
  ok('texto: títulos e índice', (await index.getByRole('button').allInnerTexts()).join() === 'Decisões,Contatos,Para subir de novo') // prettier-ignore
  ok('texto: datas, valor, telefone e link', (await count('date')) === 2 && (await count('money')) === 1 && (await count('phone')) === 1 && (await count('link')) === 1) // prettier-ignore
  ok('texto: comando', (await editor.locator('.cm-nt-command').innerText()) === 'docker compose up -d')
  ok('texto: sem números de linha', (await notes.locator('.cm-gutters').count()) === 0)
  await editor.getByText('Portal novo').click()
  await page.screenshot({ path: OUT + '/2-texto.png' })
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+c')
  ok(
    'copia o texto puro',
    (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r/g, '') === TXT,
  )
  await notes.getByRole('button', { name: 'Sem cor' }).click()
  await page.waitForTimeout(200)
  ok('sem cor', (await count('title')) + (await count('date')) === 0)
  await notes.getByRole('button', { name: 'Com cor' }).click()

  // ---------- Código dentro de um .txt
  await open('Seed')
  ok('reconhece o SQL', /^SQL/.test(await footer.innerText()), await footer.innerText())
  await page.waitForTimeout(300)
  const color = (text) => editor.getByText(text, { exact: true }).first().evaluate((e) => getComputedStyle(e).color) // prettier-ignore
  ok('comandos com cor, comentário não', (await color('INSERT')) !== (await color('-- ')).toString())
  ok('traços viram linha', (await count('rule')) === 4, await count('rule'))
  ok('título do bloco', (await count('tag')) === 1 && (await index.getByRole('button').allInnerTexts()).join() === 'Conta de demonstração (let it be),Parâmetros') // prettier-ignore
  ok('função com cor', (await editor.locator('.cm-nt-call').allInnerTexts()).join() === 'CURDATE')
  await index.getByRole('button', { name: 'Parâmetros' }).click()
  await page.waitForTimeout(200)
  await page.screenshot({ path: OUT + '/3-sql.png' })
  await footer.getByRole('button', { name: /^Tipo da nota/ }).click()
  await page.screenshot({ path: OUT + '/4-tipo.png' })
  await page.getByRole('menuitem', { name: 'Texto', exact: true }).click()
  await page.waitForTimeout(300)
  ok('troca o tipo na mão', /^Texto/.test(await footer.innerText()))
  await open('script')
  await open('Seed')
  ok('e lembra a escolha', /^Texto/.test(await footer.innerText()))
  await footer.getByRole('button', { name: /^Tipo da nota/ }).click()
  await page.getByRole('menuitem', { name: 'Automático' }).click()
  await page.waitForTimeout(300)
  ok('automático volta', /^SQL/.test(await footer.innerText()))
  ok('nada foi gravado só de olhar', read('Seed.txt') === SQL && read('Reunião.txt') === TXT)
  await open('script')
  await page.waitForTimeout(400)
  ok('Python com cor', (await editor.locator('.cm-line').first().locator('span').count()) > 0)

  // ---------- Nota nova, colando um script
  await page.evaluate(() => window.api.library.create('notas', '', 'Colada.txt', 'file', ''))
  await page.waitForTimeout(700)
  await open('Colada')
  await editor.click()
  await page.evaluate((t) => navigator.clipboard.writeText(t), SQL)
  await page.keyboard.press('Control+v')
  await page.waitForTimeout(500)
  ok('colar um script muda para SQL', /^SQL/.test(await footer.innerText()))
  await page.keyboard.press('Control+z')
  await save()
  ok('e o Desfazer continua valendo', read('Colada.txt') === '')

  await page.evaluate(() => (document.documentElement.dataset.theme = 'papel'))
  for (const [name, n] of [
    ['Publicar', 6],
    ['Reunião', 7],
    ['Seed', 8],
  ]) {
    await open(name)
    await page.screenshot({ path: `${OUT}/${n}-claro.png` })
  }
  await page.setViewportSize({ width: 960, height: 620 })
  await open('Reunião')
  await page.screenshot({ path: OUT + '/5-estreita.png' })
  ok('sem erros na página', errors.length === 0, errors.join(' | '))
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
