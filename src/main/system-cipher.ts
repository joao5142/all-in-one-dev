import { safeStorage } from 'electron'
import type { Cipher } from './services/sql/sql-connections'

/** Cofre do sistema (DPAPI no Windows). No Linux sem chaveiro o Electron usaria chave fixa: não serve. */
export const electronCipher: Cipher = {
  available: () =>
    safeStorage.isEncryptionAvailable() &&
    !(process.platform === 'linux' && safeStorage.getSelectedStorageBackend?.() === 'basic_text'),
  encrypt: (text) => safeStorage.encryptString(text).toString('base64'),
  decrypt: (data) => safeStorage.decryptString(Buffer.from(data, 'base64')),
}
