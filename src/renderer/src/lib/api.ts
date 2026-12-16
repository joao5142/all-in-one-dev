import type { DevSuiteApi } from '@shared/ipc'

/**
 * Acesso único ao processo principal. Os componentes importam `api` daqui em vez
 * de ler `window.api` direto, o que facilita trocar por um mock nos testes.
 */
export const api: DevSuiteApi = window.api
