// Assistente + Horas de verdade (IPC, trava de alterações, ferramentas e cartão), com um
// servidor local no papel do modelo. Refaz a conversa que quebrava: o modelo pergunta
// "Confirma?", o usuário responde "Confirmar" e o modelo diz que está com problema técnico.
const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  http = require('http'),
  cp = require('child_process')
const OUT = out('assistente-horas')
const ok = (name, cond, extra = '') => console.log(cond ? 'OK  ' : 'FALHOU', name, cond ? '' : extra)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
const nav = (page, name) =>
  page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: new RegExp('^' + name) })
    .first()
    .click()

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const daysAgo = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return iso(d)
}
const LAST = daysAgo(5) // já lançado
const D1 = daysAgo(3)
const EMPTY = daysAgo(2) // sem commit
const D2 = daysAgo(1)

// Repositório com um commit num dia já lançado e dois em dias que faltam.
const repo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ds-repos-')), 'coop-web')
fs.mkdirSync(repo, { recursive: true })
const git = (args, date) =>
  cp.execFileSync('git', ['-C', repo, ...args], {
    env: { ...process.env, GIT_AUTHOR_DATE: `${date}T12:00:00`, GIT_COMMITTER_DATE: `${date}T12:00:00` },
    stdio: 'pipe',
  })
cp.execFileSync('git', ['init', '-q', '-b', 'main', repo])
git(['config', 'user.email', 'eu@joao.dev'], LAST)
git(['config', 'user.name', 'João'], LAST)
let n = 0
for (const [date, msg] of [
  [LAST, 'feat: tela de login que ja foi lancada'],
  [D1, 'feat: filtro de associados por situação'],
  [D2, 'fix: importação de planilha com acento'],
]) {
  fs.writeFileSync(path.join(repo, `f${n++}.txt`), msg)
  git(['add', '.'], date)
  git(['commit', '-q', '-m', msg], date)
}

// O "modelo": cada pedido recebe o próximo passo do roteiro (chamadas de ferramenta ou texto).
const requests = []
const script = [
  [['horas_levantar_atividade', { projeto: 'Coopanest', desde: daysAgo(6), ate: iso(new Date()) }]],
  'Encontrei atividade em 2 dias que ainda não têm lançamento. Confirma o registro de todas essas horas?',
  'Ainda estou com um problema técnico e não consigo registrar as horas para você neste momento. Peço desculpas por isso.',
  [
    [
      'horas_adicionar_dias',
      {
        projeto: 'Coopanest',
        lancamentos: [
          { data: LAST, titulo: 'Tela de login de novo', descricao: null },
          {
            data: D1,
            titulo: 'Filtro de associados por situação',
            descricao: '- Filtro na lista',
            horas: null,
          },
          { data: EMPTY, titulo: 'Dia sem atividades registradas' },
          { data: D2, titulo: 'Importação de planilha com acento' },
        ],
      },
    ],
  ],
  'Está no cartão para você aprovar.',
  'Nada: está tudo lançado.',
]
const sse = (chunks) => chunks.map((c) => `data: ${JSON.stringify(c)}\n\n`).join('') + 'data: [DONE]\n\n'
const chunk = (delta, finish = null, usage) => ({
  id: 'gen-1',
  object: 'chat.completion.chunk',
  created: 1,
  model: 'teste/modelo',
  choices: [{ index: 0, delta, finish_reason: finish }],
  ...(usage ? { usage } : {}),
})
const server = http.createServer((req, res) => {
  if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) {
    res.writeHead(404).end('{}')
    return
  }
  let body = ''
  req.on('data', (d) => (body += d))
  req.on('end', () => {
    requests.push(JSON.parse(body))
    const step = script.shift() ?? 'fim do roteiro'
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    if (typeof step === 'string')
      res.end(
        sse([
          chunk({ role: 'assistant', content: step }),
          chunk({}, 'stop', { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 }),
        ]),
      )
    else
      res.end(
        sse([
          chunk({
            role: 'assistant',
            content: null,
            tool_calls: step.map(([name, args], index) => ({
              index,
              id: `call_${requests.length}_${index}`,
              type: 'function',
              function: { name, arguments: JSON.stringify(args) },
            })),
          }),
          chunk({}, 'tool_calls'),
        ]),
      )
  })
})
const text = (request) => JSON.stringify(request?.messages ?? '')
const toolNames = (request) => (request?.tools ?? []).map((t) => t.function.name)

;(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: {
      ...testEnv(home, {
        OPENROUTER_API_KEY: 'sk-or-v1-teste-e2e',
        OPENROUTER_BASE_URL: `http://127.0.0.1:${server.address().port}/api/v1`,
      }),
    },
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1360, height: 860 })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  await page.waitForTimeout(500)

  await app.evaluate(({ dialog }, folder) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
  }, repo)
  const projectId = await page.evaluate(
    async ({ LAST }) => {
      await window.api.assistant.addReadFolder()
      await window.api.assistant.saveSettings({ gitIdentities: ['eu@joao.dev'] })
      const p = await window.api.hours.saveProject({
        name: 'Coopanest',
        billing: 'fixed',
        sources: ['coop-web'],
      })
      await window.api.hours.addEntry(p.id, { date: LAST, title: 'Tela de login' })
      return p.id
    },
    { LAST },
  )
  await nav(page, 'Assistente')
  await page.waitForTimeout(800)
  const tool = page.locator('[data-tool="assistant"]')
  const box = tool.locator('textarea')
  const ask = async (q, wait = 2500) => {
    await box.fill(q)
    await box.press('Enter')
    await page.waitForTimeout(wait)
  }

  // 1) O pedido: o levantamento só traz o que falta.
  await ask('registre as horas do Coopanest')
  ok(
    'a ferramenta de lançar foi entregue (o pedido libera criar)',
    toolNames(requests[0]).includes('horas_adicionar_dias'),
  )
  ok(
    'a situação das Horas diz até quando está lançado',
    new RegExp(
      `lançado até ${LAST} · (faltam em|\\d+ dias úteis sem lançamento em|\\d{4}-\\d{2} em dia)`,
    ).test(text(requests[0])),
    text(requests[0]).slice(-600),
  )
  const levantamento = text(requests[1])
  ok(
    'o modelo recebe os dias que faltam',
    levantamento.includes(D1) && levantamento.includes('filtro de associados'),
  )
  ok(
    'o dia já lançado vai só como data, sem os commits dele',
    levantamento.includes('dias_ja_lancados') && !levantamento.includes('tela de login que ja foi lancada'),
  )
  ok(
    'o passo na tela diz o que falta e o que já está lançado',
    (await tool.locator('text=/2 dias com atividade sem lançamento · 1 já lançado/').count()) === 1,
  )
  await page.screenshot({ path: OUT + '/1-pergunta-confirma.png' })

  // 2) "Confirmar": o modelo desiste, o app obriga a ferramenta e o cartão aparece.
  await ask('Confirmar', 3500)
  ok('"Confirmar" libera a ferramenta de lançar', toolNames(requests[2]).includes('horas_adicionar_dias'))
  ok(
    'as instruções levam o assunto em andamento, nas palavras do usuário',
    /Assunto em andamento[^"]*\\"registre as horas do Coopanest\\" → \\"Confirmar\\"/.test(text(requests[2])),
    text(requests[2]).match(/Assunto em andamento.{0,200}/)?.[0],
  )
  ok(
    'segunda volta obrigando uma ferramenta',
    requests[3]?.tool_choice === 'required',
    String(requests[3]?.tool_choice),
  )
  ok(
    'a segunda volta diz que as ferramentas funcionam',
    text(requests[3]).includes('estão disponíveis e funcionando'),
  )
  ok('a desistência não fica na tela', (await tool.locator('text=/problema técnico/').count()) === 0)
  ok('a resposta final aparece', (await tool.locator('text=Está no cartão para você aprovar.').count()) === 1)
  ok(
    'cartão só com os 2 dias que faltam',
    (await tool.locator('button:has-text("Gravar 2 dias")').count()) === 1,
  )
  ok(
    'o modelo fica sabendo o que ficou fora do cartão',
    text(requests[4]).includes(`${LAST}: já tem lançamento`) &&
      text(requests[4]).includes(`${EMPTY}: sem atividade`),
    text(requests[4]).slice(-500),
  )
  ok(
    'sem aviso de erro na resposta',
    (await tool.locator('[aria-label="Aviso sobre a resposta"]').count()) === 0,
  )
  await page.screenshot({ path: OUT + '/2-cartao.png' })

  // 3) Grava e pergunta o que falta: o histórico e a situação já sabem.
  await tool.locator('button:has-text("Gravar 2 dias")').click()
  await page.waitForTimeout(600)
  const saved = await page.evaluate(async (id) => {
    const months = await window.api.hours.months(id)
    return months.reduce((sum, m) => sum + m.entries, 0)
  }, projectId)
  ok('gravou os 2 dias (3 lançamentos no projeto)', saved === 3, String(saved))
  await ask('o que falta?')
  const after = text(requests[5])
  ok(
    'a situação passa a dizer o novo último dia',
    after.includes(`lançado até ${D2}`),
    after.match(/lançado até.{0,60}/)?.[0],
  )
  ok(
    'o histórico leva os dias do cartão e que ele foi aplicado',
    /\[Cartão \\"Lançar nas Horas · Coopanest\\" \([^)]*dias: [^)]*\): APLICADO pelo usuário \(2 lançamentos gravados em Coopanest\)\]/.test(
      after,
    ),
    after.match(/\[Cartão.{0,220}/)?.[0],
  )
  ok('o roteiro foi usado até o fim', script.length === 0, String(script.length))
  await page.screenshot({ path: OUT + '/3-depois.png' })

  console.log('erros:', JSON.stringify(errors))
  ok('sem erros na página', errors.length === 0)
  await app.close()
  server.close()
})().catch((e) => {
  console.error('FAIL', e.message)
  process.exit(1)
})
