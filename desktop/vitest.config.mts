import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // «electron» apunta a un sustituto: las pruebas no necesitan el binario descargado
  resolve: { alias: { '@shared': resolve('src/shared'), electron: resolve('tests/stubs/electron.ts') } },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' }
})
