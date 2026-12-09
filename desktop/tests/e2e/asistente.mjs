// Recorrido del Asistente con el simulador local (perfil temporal, sin API key):
// resumen de las fuentes, título sugerido y una pregunta. Falla si la interfaz se queda en blanco.
// Uso: node tests/e2e/asistente.mjs <carpeta-capturas> tests/e2e/ejemplo_requisitos.txt
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-asistente-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const texto = readFileSync(process.argv[3] ?? 'tests/e2e/ejemplo_requisitos.txt', 'utf8')
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const exe = process.env.DM_EXE ?? 'node_modules/electron/dist/electron.exe'
const proceso = spawn(exe, [...(process.env.DM_EXE ? [] : ['.']), '--remote-debugging-port=9337'], { env, stdio: 'ignore' })
const resultado = { pasos: [], errores: [] }
const ok = (paso, detalle = true) => resultado.pasos.push({ paso, detalle })
const fallo = (msg) => { throw new Error(msg) }

let navegador
for (let i = 0; i < 40 && !navegador; i++) {
  await new Promise((r) => setTimeout(r, 500))
  navegador = await chromium.connectOverCDP('http://127.0.0.1:9337').catch(() => null)
}
let w
for (let i = 0; i < 40 && !w; i++) {
  w = navegador.contexts()[0]?.pages().find((p) => !p.url().startsWith('devtools'))
  if (!w) await new Promise((r) => setTimeout(r, 250))
}
await w.setViewportSize({ width: 1440, height: 860 }).catch(() => {})
const foto = (n) => w.screenshot({ path: join(salida, `${n}.png`) })
w.on('pageerror', (e) => resultado.errores.push(e.message))
w.on('console', (m) => m.type() === 'error' && resultado.errores.push(m.text()))
const viva = async (paso) => { if (!(await w.locator('.titlebar, .app-titulo, header').count())) fallo(`La interfaz quedó en blanco después de: ${paso}`) }

try {
  await w.waitForSelector('.welcome')
  await w.waitForSelector('.tour', { timeout: 5000 })
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: 'Pegar texto' }).first().click()
  let pegado = texto
  if (process.env.DM_PDF) {
    const r = await w.evaluate(async (ruta) => window.documentor.documentos.leerArrastrado(ruta), process.env.DM_PDF)
    pegado = r.valor?.texto ?? r.valor?.documento?.texto ?? JSON.stringify(r).slice(0, 300)
    ok('pdf', `${pegado.length} caracteres`)
  }
  await w.locator('dialog textarea').fill(pegado)
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')

  if (process.env.DM_MATERIAL) {
    await w.getByRole('button', { name: /Generar flashcards/ }).click()
    await w.waitForSelector('.card-wrap', { timeout: 20000 })
    await w.getByRole('tab', { name: 'Examen' }).click()
    for (const nombre of [/Verdadero/, /Respuesta abierta/]) await w.locator('.chip-toggle', { hasText: nombre }).click()
    await w.getByRole('button', { name: /Generar examen/ }).click()
    await w.waitForSelector('.examen', { timeout: 20000 })
    for (const t of ['Mapa mental', 'Infografía']) {
      await w.getByRole('tab', { name: t }).click()
      const b = w.getByRole('button', { name: /Generar/ }).first()
      if (await b.count()) { await b.click(); await w.waitForTimeout(2500) }
    }
    ok('material generado')
  }
  await w.getByRole('button', { name: /Resumir fuentes/ }).click()
  await w.waitForSelector('.as-resumen', { timeout: 15000 }).catch(() => {})
  await w.waitForTimeout(400)
  await foto('01-resumen')
  await viva('Resumir fuentes')
  if (!(await w.locator('.as-resumen').count())) fallo('No apareció el resumen')
  ok('resumen', (await w.locator('.as-resumen').innerText()).slice(0, 400))

  const sugerir = w.getByRole('button', { name: /Sugerir nombre/ })
  if (await sugerir.count()) {
    await sugerir.click(); await w.waitForTimeout(1500); await viva('Sugerir nombre'); await foto('02-titulo')
    ok('titulo')
  }
  await w.getByRole('tab', { name: 'Preguntar' }).click()
  const campo = w.locator('.asistente textarea, .asistente input[type="text"]').first()
  await campo.fill(process.env.DM_PREGUNTA ?? '¿Qué es la validación de requisitos?')
  await w.keyboard.press('Enter')
  await w.waitForTimeout(2500)
  await viva('Preguntar'); await foto('03-pregunta')
  ok('pregunta', (await w.locator('.as-mensajes').innerText()).slice(-500))
  await w.getByRole('tab', { name: 'Resumen' }).click()
  await w.waitForTimeout(500); await viva('pestaña Resumen'); await foto('04-pestana-resumen')
  await w.getByRole('button', { name: /Actualizar/ }).click()
  await w.waitForTimeout(2500); await viva('Actualizar resumen'); await foto('05-actualizar')
  if (await w.locator('.limite-error').count()) fallo('Un módulo mostró el aviso de error')
  ok('pestaña y actualizar')

  // v2.2.1: interruptor de Ollama en Configuración (sin servidor local: debe mostrar el estado dentro de la sección)
  await w.keyboard.press('Control+,')
  await w.getByRole('tab', { name: 'Inteligencia artificial' }).click()
  const interruptor = w.getByRole('switch', { name: /Usar Ollama/ })
  await interruptor.scrollIntoViewIfNeeded()
  await foto('06-ollama-apagado')
  await interruptor.click({ force: true })
  await w.waitForSelector('.ollama-modelo', { timeout: 8000 })
  await w.waitForTimeout(800)
  await w.locator('.ollama-modelo').scrollIntoViewIfNeeded()
  await foto('07-ollama-encendido')
  const fila = await w.locator('.ollama-fila').boundingBox()
  const llave = await w.locator('.ollama-fila .interruptor').boundingBox()
  if (!fila || !llave || llave.x + llave.width > fila.x + fila.width + 1) fallo('El interruptor de Ollama se sale de su fila')
  ok('ollama', (await w.locator('.ollama-aviso, .ollama-estado').allInnerTexts()).join(' | '))
  await interruptor.click({ force: true })
  await w.keyboard.press('Escape')
} catch (e) {
  resultado.errores.push('FALLO: ' + e.message)
  await foto('99-fallo').catch(() => {})
} finally {
  console.log(JSON.stringify(resultado, null, 2))
  await navegador.close().catch(() => {})
  proceso.kill()
  process.exitCode = resultado.errores.length ? 1 : 0
}
