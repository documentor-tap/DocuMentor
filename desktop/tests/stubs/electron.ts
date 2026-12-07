// Sustituto de «electron» para las pruebas unitarias (vitest lo usa por alias en vitest.config.mts).
// Así «npm test» funciona aunque el binario de Electron no se haya descargado (npm 11 bloquea su
// script de instalación) y ninguna prueba intenta instalarlo en paralelo. Las pruebas que necesitan
// otro comportamiento siguen usando vi.mock('electron', ...).
import { tmpdir } from 'node:os'

export const app = {
  getPath: () => tmpdir(),
  getAppPath: () => tmpdir(),
  getVersion: () => '0.0.0-pruebas',
  isReady: () => false,
  isPackaged: false
}
export const safeStorage = {
  isEncryptionAvailable: () => false,
  encryptString: (s: string) => Buffer.from(s, 'utf8'),
  decryptString: (b: Buffer) => b.toString('utf8')
}
export const net = {}
export const shell = { openExternal: async () => undefined, openPath: async () => '' }
export const dialog = {
  showSaveDialog: async () => ({ canceled: true, filePath: undefined }),
  showOpenDialog: async () => ({ canceled: true, filePaths: [] as string[] })
}
export const ipcMain = { handle: () => undefined, on: () => undefined }
export class BrowserWindow {
  static getAllWindows(): BrowserWindow[] { return [] }
  static fromWebContents(): BrowserWindow | null { return null }
}
export default { app, safeStorage, net, shell, dialog, ipcMain, BrowserWindow }
