const { _electron, ARGS, ELECTRON, testEnv, out } = require('./lib.cjs')
const fs = require('fs'),
  path = require('path'),
  os = require('os')
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-home-'))
let failed = 0
const ok = (name, cond, extra = '') => {
  if (!cond) failed++
  console.log(cond ? 'OK  ' : 'FALHOU', name, extra)
}
;(async () => {
  const app = await _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: {
      ...testEnv(home),
      OPENROUTER_API_KEY: 'sk-or-teste',
      OPENROUTER_ASSISTANT_MODEL: 'google/gemini-2.5-flash',
      OPENROUTER_SQL_MODEL: 'anthropic/claude-haiku-5.5',
    },
  })
  const page = await app.firstWindow()
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.getByRole('button', { name: 'Usar esta pasta' }).click()
  const st = await page.evaluate(() => window.api.assistant.status())
  ok('assistente usa o modelo do .env', st.modelFromEnv === 'google/gemini-2.5-flash', st.modelFromEnv)
  ok('padrão de Ajustes continua gemini', /gemini/.test(st.settings.model), st.settings.model)
  const sq = await page.evaluate(() => window.api.sql.agentStatus())
  ok(
    'agente SQL usa o modelo do .env',
    sq.model === 'anthropic/claude-haiku-5.5' && sq.fromEnv,
    JSON.stringify(sq),
  )
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Assistente/ })
    .first()
    .click()
  await page.waitForTimeout(600)
  ok(
    'chip mostra o modelo efetivo',
    /gemini-2\.5-flash(?!-lite)/.test(await page.locator('div[data-tool="assistant"] header').innerText()),
  )
  await page
    .locator('nav[aria-label="Navegação"] button')
    .filter({ hasText: /^Ajustes/ })
    .first()
    .click()
  await page.waitForTimeout(400)
  await page.waitForTimeout(400)
  const field = page.getByLabel('Modelo (id no OpenRouter)')
  await field.scrollIntoViewIfNeeded()
  ok(
    'campo do modelo travado com a explicação',
    (await field.isDisabled()) &&
      (await field.inputValue()) === 'google/gemini-2.5-flash' &&
      /OPENROUTER_ASSISTANT_MODEL/.test(await page.locator('body').innerText()),
  )
  await page.screenshot({ path: require('node:path').join(out('modelos-env'), 'ajustes-env.png') })
  await app.close()
  // sem env: padrão
  const app2 = await _electron.launch({ executablePath: ELECTRON, args: ARGS, env: { ...testEnv(home) } })
  const p2 = await app2.firstWindow()
  await p2.waitForTimeout(1000)
  const sq2 = await p2.evaluate(() => window.api.sql.agentStatus())
  ok('sem env: agente SQL no Sonnet 5.5', sq2.model === 'anthropic/claude-sonnet-5.5' && !sq2.fromEnv)
  ok(
    'sem env: assistente sem modelo do env',
    (await p2.evaluate(() => window.api.assistant.status())).modelFromEnv === null,
  )
  await app2.close()
  console.log(failed ? `\n${failed} FALHA(S)` : '\nTUDO OK')
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
