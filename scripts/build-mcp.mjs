// Gera o servidor MCP das Horas (out/mcp/horas-mcp.cjs) pela API do esbuild.
// Pela API, e não pelo comando `esbuild`: o npm não cria o atalho do comando para pacotes
// com script de instalação bloqueado (allowScripts no package.json), e no Windows ele falta.
import { build } from 'esbuild'

await build({
  entryPoints: ['src/mcp/server.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  outfile: 'out/mcp/horas-mcp.cjs',
  logLevel: 'warning',
})
