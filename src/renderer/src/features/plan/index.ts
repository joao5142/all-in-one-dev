/**
 * API pública da ferramenta Plano: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { manifest } from './manifest'
export { isDayOff, relativeDay, roomText } from './plan-logic'
export { usePlan } from './plan-store'
