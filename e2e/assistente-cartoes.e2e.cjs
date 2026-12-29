// Cartões de confirmação e perguntas com opções no Assistente (modelo de mentira).
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const OUT = out('assistente-cartoes')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()

/** Troca o envio por um roteiro: cada pergunta devolve eventos prontos. */
async function fake(app, page) {
  const status = await page.evaluate(() => window.api.assistant.status())
  await app.evaluate(({ ipcMain }, status) => {
    ipcMain.removeHandler('assistant:status')
    ipcMain.handle('assistant:status', () => ({ ...status, hasKey: true }))
    ipcMain.removeHandler('assistant:send')
    ipcMain.handle('assistant:send', async (e, chatId, turns) => {
      globalThis.__turns = turns
      const last = turns[turns.length - 1].text
      const send = (event) => e.sender.send('assistant:event', { chatId, event })
      const step = (kind, target, detail) => {
        const id = 'a' + Math.random().toString(36).slice(2)
        send({ type: 'activity', activity: { id, kind, target, detail, ok: true } })
      }
      setTimeout(() => {
        if (/inventa/.test(last)) {
          send({ type: 'text', delta: '14/12: commit sobre "Ajustes na UI do dashboard".' })
          send({
            type: 'warning',
            message: 'Nesta resposta nenhum commit nem sessão do Claude Code foi lido.',
          })
        } else if (/snippet/i.test(last)) {
          send({ type: 'text', delta: 'Propus guardar o comando como snippet.' })
          send({
            type: 'proposal',
            proposal: {
              id: 'p-snip',
              title: 'Adicionar snippet',
              subtitle: 'Código · Snippets',
              action: 'Adicionar snippet',
              preview: {
                type: 'snippet',
                title: 'Ver log com autor',
                category: 'git',
                code: 'git log --oneline --author="joao" -20',
              },
              open: { type: 'snippets' },
              local: {
                type: 'snippet-add',
                title: 'Ver log com autor',
                category: 'git',
                code: 'git log --oneline --author="joao" -20',
              },
            },
          })
        } else if (/tarefa/i.test(last)) {
          send({
            type: 'proposal',
            proposal: {
              id: 'p-task',
              title: 'Criar tarefa',
              subtitle: 'Foco · Tarefas',
              action: 'Criar tarefa',
              preview: { type: 'task', text: 'Revisar PR do SQL', tags: ['trabalho'], priority: 'alta' },
              open: { type: 'focus' },
              local: { type: 'task-add', text: 'Revisar PR do SQL', tags: ['trabalho'], priority: 'alta' },
            },
          })
        } else if (/coop/.test(last)) {
          step('read', 'Horas · projetos', '2 projetos')
          send({
            type: 'question',
            question: {
              id: 'q1',
              text: 'Achei dois projetos com “coop”. Qual deles?',
              options: ['Coopanest', 'Cooperativa Sul'],
            },
          })
        } else if (/Coopanest/.test(last)) {
          step('read', 'Horas · Coopanest · 2026-12', '6 lançamentos')
          step('read', 'Horas · atividade de Coopanest · 2026-12-15 a 2026-12-22', '23 commits · 9 sessões')
          send({ type: 'text', delta: 'Levantei o que você fez de 15 a 22 de dezembro.' })
          send({
            type: 'proposal',
            proposal: {
              id: 'p-horas-desconhecida',
              title: 'Lançar nas Horas · Coopanest',
              subtitle: 'ter 15/12 a ter 22/12 · 2 dias · 15h',
              action: 'Gravar 2 dias',
              preview: {
                type: 'hours',
                rows: [
                  {
                    data: 'ter 15/12',
                    horas: '8h',
                    titulo: 'Filtro de associados',
                    descricao: '- Filtro por situação\n- Testes da busca',
                  },
                  {
                    data: 'qua 16/12',
                    horas: '7h',
                    titulo: 'Importação de planilha',
                    descricao: '- Leitura do .xlsx',
                  },
                ],
              },
              open: { type: 'hours' },
            },
          })
        } else {
          send({ type: 'text', delta: 'Ok.' })
        }
        send({ type: 'done', usage: { inputTokens: 10, outputTokens: 10 } })
      }, 60)
    })
  }, status)
}

;(async () => {
  const app = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await nav(page, 'Assistente')
  await page.waitForTimeout(600)
  await fake(app, page)
  await page.reload()
  await page.waitForTimeout(1200)
  await fake(app, page).catch(() => {})
  const box = page.locator('[data-tool="assistant"] textarea')
  const ask = async (q) => {
    await box.fill(q)
    await box.press('Enter')
    await page.waitForTimeout(700)
  }
  const tool = page.locator('[data-tool="assistant"]')

  // Snippet: cartão, clique, Abrir, Desfazer
  await ask('salva como snippet: git log --oneline --author="joao" -20')
  ok('cartão do snippet', (await tool.locator('button:has-text("Adicionar snippet")').count()) === 1)
  ok('sem contador de tokens', (await tool.locator('text=/tokens/').count()) === 0)
  ok(
    'sem botões "Sim, pode seguir"',
    (await tool.locator('button:has-text("Sim, pode seguir")').count()) === 0,
  )
  await page.screenshot({ path: OUT + '/1-snippet-cartao.png' })
  await tool.locator('button:has-text("Adicionar snippet")').click()
  await page.waitForTimeout(300)
  ok('snippet aplicado', (await tool.locator('text=Snippet adicionado em git').count()) === 1)
  await page.screenshot({ path: OUT + '/2-snippet-aplicado.png' })
  await tool.locator('button:has-text("Abrir no Código")').click()
  await page.waitForTimeout(600)
  ok(
    'abre o Código na aba Snippets com o snippet novo',
    (await page
      .locator('[data-tool="code"] [role="tab"][aria-selected="true"]:has-text("Snippets")')
      .count()) === 1 &&
      (await page.locator('[data-tool="code"]', { hasText: 'Ver log com autor' }).count()) === 1,
  )
  await nav(page, 'Assistente')
  await page.waitForTimeout(400)
  await tool.locator('button:has-text("Desfazer")').click()
  await page.waitForTimeout(300)
  ok('desfazer tira o snippet', (await tool.locator('text=Snippet retirado').count()) === 1)

  // Tarefa
  await ask('cria uma tarefa pra revisar o PR do SQL #trabalho !alta')
  await tool.locator('button:has-text("Criar tarefa")').click()
  await page.waitForTimeout(300)
  await nav(page, 'Foco')
  await page.waitForTimeout(500)
  ok(
    'tarefa aparece no Foco',
    (await page.locator('[data-tool="focus"]', { hasText: 'Revisar PR do SQL' }).count()) === 1,
  )
  await nav(page, 'Assistente')
  await page.waitForTimeout(400)

  // Pergunta com opções
  await ask('fecha as horas do coop')
  ok('opções viram botões', (await tool.locator('button:has-text("Cooperativa Sul")').count()) === 1)
  await page.screenshot({ path: OUT + '/3-pergunta.png' })
  await tool.locator('button:has-text("Coopanest")').first().click()
  await page.waitForTimeout(800)
  ok('a opção vira a resposta do usuário', (await tool.locator('text=Respondido: Coopanest').count()) === 1)
  const turns = await app.evaluate(() => globalThis.__turns)
  ok(
    'o histórico leva o que aconteceu nos cartões',
    turns.some(
      (t) =>
        t.role === 'assistant' &&
        t.text.includes(
          '[Cartão "Adicionar snippet" (Código · Snippets): aplicado e depois desfeito pelo usuário',
        ),
    ),
    JSON.stringify(turns.map((t) => t.text.slice(-90))),
  )
  ok('cartão das horas', (await tool.locator('button:has-text("Gravar 2 dias")').count()) === 1)
  await page.screenshot({ path: OUT + '/4-horas-cartao.png' })
  // Proposta que o processo principal não conhece (ex.: app reiniciado): erro claro no cartão
  await tool.locator('button:has-text("Gravar 2 dias")').click()
  await page.waitForTimeout(400)
  ok(
    'proposta expirada avisa no cartão',
    (await tool.locator('[role="alert"]:has-text("expirou")').count()) === 1,
  )
  await tool.locator('button:has-text("Cancelar")').last().click()
  await page.waitForTimeout(200)
  ok('cancelar', (await tool.locator('text=Cancelado: Lançar nas Horas').count()) === 1)

  // Aviso de resposta sem apoio nas ferramentas
  await ask('inventa umas horas')
  ok('aviso de dados não lidos', (await tool.locator('[aria-label="Aviso sobre a resposta"]').count()) === 1)
  await page.screenshot({ path: OUT + '/5-aviso.png' })

  // Cabeçalho: só a troca de modelo
  ok('cabeçalho sem os chips de alcance', (await page.locator('text=só a biblioteca').count()) === 0)
  await tool.locator('button[title*="Trocar o modelo"]').click()
  await page.waitForTimeout(200)
  ok('menu de modelos', (await page.locator('text=Outro modelo…').count()) === 1)
  await page.keyboard.press('Escape')
  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
