/**
 * API pública da ferramenta Código: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { useAllSnippets, useSnippets } from './snippets/snippets-store'
export { openSnippets } from './code-tab'
export { manifest } from './manifest'
