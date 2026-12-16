/**
 * API pública da ferramenta Assistente: o que o resto do app pode usar dela.
 * Fora desta pasta, importe só daqui (ou do manifest.ts); o resto é interno.
 */
export { AssistantSettings as SettingsPanel } from './AssistantSettings'
export { useAssistant } from './assistant-store'
export { manifest } from './manifest'
