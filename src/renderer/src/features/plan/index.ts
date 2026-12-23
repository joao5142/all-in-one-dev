/**
 * API pública da ferramenta Plano: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { manifest } from './manifest'
export { AddTask } from './AddTask'
export { frontStyle } from './front-tone'
export { capacityOf, holidayOf, isDayOff, isLate, relativeDay, roomText, totalMinutes } from './plan-logic'
export { usePlan } from './plan-store'
export { useToday } from './useToday'
