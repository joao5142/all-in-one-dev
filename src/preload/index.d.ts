import type { DevSuiteApi } from '../shared/ipc'

declare global {
  interface Window {
    api: DevSuiteApi
  }
}

export {}
