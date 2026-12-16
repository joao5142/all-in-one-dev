/**
 * Base dos testes de ponta a ponta: abre o app de verdade (Electron) com o
 * Playwright, numa pasta temporária. AIO_TEST_HOME faz o app guardar dados,
 * biblioteca e documentos lá dentro, e ignorar o .env do projeto: nada encosta
 * nos seus dados reais.
 */
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright-core')

const APP = path.resolve(__dirname, '..')
const ELECTRON = require('electron')
/**
 * Argumentos do Electron. O sandbox do Chromium fica ligado; só é desligado
 * quando o teste roda como root no Linux (contêiner de CI), onde ele não sobe.
 */
const ARGS = [APP, ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : [])]

/** Pasta temporária nova para um teste. */
function tempHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'aio-e2e-'))
}

/** Variáveis do app de teste: pasta isolada e sem chave do OpenRouter (cada teste põe a sua, se precisar). */
function testEnv(home, extra = {}) {
  return {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    XDG_CONFIG_HOME: path.join(home, '.config'),
    AIO_TEST_HOME: home,
    OPENROUTER_API_KEY: '',
    OPENROUTER_BASE_URL: '',
    OPENROUTER_ASSISTANT_MODEL: '',
    OPENROUTER_SQL_MODEL: '',
    ...extra,
  }
}

function launch(home = tempHome(), extraEnv = {}) {
  return _electron.launch({
    executablePath: ELECTRON,
    args: ARGS,
    env: testEnv(home, extraEnv),
  })
}

/** Pasta das capturas de tela de um teste (e2e/out/<nome>). */
function out(name) {
  const dir = path.join(__dirname, 'out', name)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

module.exports = { APP, ARGS, ELECTRON, _electron, tempHome, testEnv, launch, out }
