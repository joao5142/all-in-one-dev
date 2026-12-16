/**
 * Roda os testes de ponta a ponta, um de cada vez, contra o build em out/
 * (npm run e2e faz o build antes). Uso:
 *   npm run e2e               todos
 *   npm run e2e -- sql docs   só esses
 * No Linux sem tela: xvfb-run -a npm run e2e
 *
 * Um teste falha se sair com erro ou imprimir uma linha "FALHOU".
 */
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const TIMEOUT_MS = 5 * 60 * 1000
const only = process.argv.slice(2)
const files = fs
  .readdirSync(__dirname)
  .filter((f) => f.endsWith('.e2e.cjs'))
  .filter((f) => only.length === 0 || only.includes(f.replace('.e2e.cjs', '')))
  .sort()

function runOne(file) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(process.execPath, [path.join(__dirname, file)], {
      cwd: path.resolve(__dirname, '..'),
    })
    let output = ''
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    const timer = setTimeout(() => {
      output += '\nFALHOU: passou do tempo limite'
      child.kill()
    }, TIMEOUT_MS)
    child.on('close', (code) => {
      clearTimeout(timer)
      const failed = code !== 0 || /^FALHOU/m.test(output)
      const skipped = /^PULADO/m.test(output)
      const oks = (output.match(/^OK/gm) ?? []).length
      resolve({ file, failed, skipped, oks, output, s: Math.round((Date.now() - started) / 1000) })
    })
  })
}

;(async () => {
  let failures = 0
  for (const file of files) {
    const r = await runOne(file)
    const name = file.replace('.e2e.cjs', '')
    if (r.skipped) console.log(`–  ${name}: pulado (${r.output.match(/^PULADO.*$/m)[0]})`)
    else if (r.failed) {
      failures++
      console.log(`✕  ${name}: FALHOU (${r.s} s)`)
      console.log(
        r.output
          .split('\n')
          .filter((l) => /FALHOU|Error|erro/i.test(l))
          .slice(0, 12)
          .map((l) => '     ' + l)
          .join('\n'),
      )
    } else console.log(`✓  ${name}: ${r.oks} verificações (${r.s} s)`)
  }
  console.log(failures ? `\n${failures} teste(s) com falha` : '\nTudo certo')
  process.exitCode = failures ? 1 : 0
})()
