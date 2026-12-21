// Roda o `npm audit` e falha em qualquer vulnerabilidade moderada ou pior, exceto as
// listadas em EXCECOES. Cada exceção diz por que não nos afeta, só vale para as versões
// instaladas que foram analisadas e vence numa data: depois disso o CI volta a falhar e
// alguém precisa olhar de novo.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const EXCECOES = [
  {
    id: 'GHSA-rwwr-mcmf-whxp',
    pacote: 'plist',
    // O problema está no leitor de plist binário (parseBinary), que só existe a partir da 5.x.
    // A 3.x, que o electron-builder usa, só lê e escreve plist em XML. Além disso só roda no
    // build (assinatura e .dmg do macOS), com os nossos próprios arquivos, nunca no app.
    versaoSegura: (v) => Number(v.split('.')[0]) < 4,
    motivo: 'plist 3.x não tem o leitor binário afetado; só é usado no build do macOS',
    vence: '2027-03-31',
  },
]

const NIVEIS = ['info', 'low', 'moderate', 'high', 'critical']
const MINIMO = NIVEIS.indexOf('moderate')

const r = spawnSync('npm', ['audit', '--json'], {
  encoding: 'utf8',
  shell: process.platform === 'win32',
  maxBuffer: 64 * 1024 * 1024,
})
let relatorio
try {
  relatorio = JSON.parse(r.stdout)
} catch {
  console.error('Não deu para ler a saída do npm audit:\n' + (r.stderr || r.stdout))
  process.exit(1)
}

// Versões instaladas de cada pacote, pelo package-lock.
const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))
const versoes = (nome) =>
  Object.entries(lock.packages ?? {})
    .filter(([caminho]) => caminho === `node_modules/${nome}` || caminho.endsWith(`/node_modules/${nome}`))
    .map(([, info]) => info.version)

const hoje = new Date().toISOString().slice(0, 10)
const falhas = []
const ignoradas = []

for (const [nome, vuln] of Object.entries(relatorio.vulnerabilities ?? {})) {
  for (const via of vuln.via) {
    if (typeof via === 'string') continue // vem de outro pacote; a causa aparece lá
    if (NIVEIS.indexOf(via.severity) < MINIMO) continue
    const id = via.url?.split('/').pop()
    const exc = EXCECOES.find((e) => e.id === id && e.pacote === nome)
    const instaladas = versoes(nome)
    if (!exc) falhas.push(`${nome} (${via.severity}): ${via.title} ${via.url}`)
    else if (hoje > exc.vence)
      falhas.push(
        `${nome}: a exceção ${id} venceu em ${exc.vence}; analise de novo e atualize scripts/audit.mjs`,
      )
    else if (!instaladas.every(exc.versaoSegura))
      falhas.push(`${nome}: a exceção ${id} não cobre a versão instalada (${instaladas.join(', ')})`)
    else ignoradas.push(`${nome} ${instaladas.join(', ')}: ${id} (${exc.motivo}; vence em ${exc.vence})`)
  }
}

for (const linha of new Set(ignoradas)) console.log('Exceção aceita: ' + linha)
if (falhas.length) {
  console.error(
    '\nVulnerabilidades moderadas ou piores:\n' + [...new Set(falhas)].map((f) => '- ' + f).join('\n'),
  )
  process.exit(1)
}
console.log('Nenhuma vulnerabilidade moderada ou pior fora das exceções.')
