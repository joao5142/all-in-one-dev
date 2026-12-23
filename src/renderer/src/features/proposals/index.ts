/**
 * API pública da ferramenta Propostas: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { manifest } from './manifest'
export { useProposals } from './proposals-store'
export { isUrgent, validityText } from './proposal-view'
