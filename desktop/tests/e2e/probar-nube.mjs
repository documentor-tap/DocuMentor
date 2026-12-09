// Abre la app con un perfil vacío, entra a Configuración y pulsa «Probar conexión».
// Uso: node tests/e2e/probar-nube.mjs   (requiere `npm run build` antes)
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = process.cwd()
const perfil = mkdtempSync(join(tmpdir(), 'documentor-probar-'))
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '' }
const exe = join(dir, 'node_modules/electron/dist/electron.exe')
const proceso = spawn(exe, [dir, '--remote-debugging-port=9335', `--user-data-dir=${join(perfil, 'ud')}`], { env, stdio: 'ignore' })
try {
  let nav
  for (let i = 0; i < 40 && !nav; i++) { await new Promise((r) => setTimeout(r, 500)); nav = await chromium.connectOverCDP('http://127.0.0.1:9335').catch(() => null) }
  let w
  for (let i = 0; i < 40 && !w; i++) { w = nav.contexts()[0]?.pages().find((p) => !p.url().startsWith('devtools')); if (!w) await new Promise((r) => setTimeout(r, 250)) }
  await w.waitForSelector('.status')
  await w.keyboard.press('Control+,')
  await w.getByRole('tab', { name: 'Nube' }).click()
  const boton = w.getByRole('button', { name: /Probar conexión/ })
  if (!(await boton.count())) {
    console.log('SIN BOTÓN ·', (await w.locator('.ajuste', { hasText: 'Respaldo en la nube' }).innerText()).replace(/\s+/g, ' '))
  } else {
    await boton.click()
    await w.waitForSelector('.diag-nube', { timeout: 40_000 })
    const ok = await w.locator('.diag-nube').getAttribute('class')
    console.log(ok.includes(' ok') ? 'OK' : 'FALLA', '·', (await w.locator('.diag-nube').innerText()).replace(/\s+/g, ' '))
    if (process.env.CAPTURA) await w.locator('.ajuste', { hasText: 'Respaldo en la nube' }).screenshot({ path: process.env.CAPTURA })
  }
  await nav.close().catch(() => {})
} finally {
  proceso.kill()
}
