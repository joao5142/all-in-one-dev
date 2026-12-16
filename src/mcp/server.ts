/**
 * Entrada do servidor MCP (stdio). O Claude Desktop ou o Claude Code iniciam
 * este arquivo com `node`, passando a pasta da biblioteca:
 *
 *   node horas-mcp.cjs --library "D:\Documents\Dev Suite"
 *
 * Ele lê e grava os mesmos arquivos que o app; não precisa do app aberto.
 * Nada pode ser escrito em stdout além do protocolo: avisos vão para stderr.
 */
import { existsSync } from 'node:fs'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { HoursService } from '../main/services/hours-service'
import { createHoursMcpServer } from './hours-mcp'

function libraryFromArgs(argv: string[]): string | null {
  const i = argv.indexOf('--library')
  return (i >= 0 ? argv[i + 1] : undefined) ?? process.env['DEV_SUITE_LIBRARY'] ?? null
}

async function main(): Promise<void> {
  const library = libraryFromArgs(process.argv.slice(2))
  if (!library || !existsSync(library)) {
    console.error(
      library
        ? `Pasta da biblioteca não encontrada: ${library}`
        : 'Informe a pasta da biblioteca: --library "<pasta>" (ou a variável DEV_SUITE_LIBRARY).',
    )
    process.exit(1)
  }
  const server = createHoursMcpServer(new HoursService(() => library))
  await server.connect(new StdioServerTransport())
  console.error(`All in One Dev · Horas (MCP) pronto. Biblioteca: ${library}`)
}

main().catch((err: unknown) => {
  console.error(err)
  process.exit(1)
})
