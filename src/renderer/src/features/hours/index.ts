/**
 * API pública da ferramenta Horas: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { HoursSettings as SettingsPanel } from './components/HoursSettings'
export { useHours } from './hours-store'
export { ReportPrintPage } from './components/ReportPrintPage'
export { manifest } from './manifest'
