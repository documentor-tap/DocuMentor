// v2.2 · Exportar e importar un cuaderno en la app real (perfil temporal, sin nube, sin API key).
// Los diálogos nativos de Windows (guardar / abrir) se sustituyen desde el proceso principal con
// Playwright, así se prueba todo el camino: menú del Kárdex → IPC → archivo .documentor.json → importación.
// Uso: npm run build && node tests/e2e/intercambio.mjs <carpeta-capturas>
import { _electron as electron } from 'playwright-core'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-intercambio-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const archivoExportado = join(perfil, 'mi-cuaderno') // sin extensión: la app debe agregar .documentor.json
const esperado = archivoExportado + '.documentor.json'
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const resultado = { pasos: [], errores: [] }
const ok = (paso, detalle = true) => resultado.pasos.push({ paso, detalle })
const fallo = (msg) => { throw new Error(msg) }
const dirCuadernos = join(perfil, '.documentor', 'cuadernos')
const cuadernos = () => readdirSync(dirCuadernos).filter((f) => f.endsWith('.json') && f !== 'indice.json').map((f) => JSON.parse(readFileSync(join(dirCuadernos, f), 'utf8')))

const app = await electron.launch({ args: ['.'], env })
const w = await app.firstWindow()
await w.setViewportSize({ width: 1440, height: 860 }).catch(() => {})
const foto = (n) => w.screenshot({ path: join(salida, `${n}.png`) })
w.on('pageerror', (e) => resultado.errores.push(e.message))
w.on('console', (m) => m.type() === 'error' && resultado.errores.push(m.text()))

try {
  // Diálogos simulados en el proceso principal
  await app.evaluate(({ dialog }, rutas) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: rutas.guardar })
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [rutas.abrir] })
  }, { guardar: archivoExportado, abrir: esperado })

  await w.waitForSelector('.welcome')
  await w.waitForSelector('.tour', { timeout: 8000 })
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: 'Pegar texto' }).first().click()
  await w.locator('dialog textarea').fill(readFileSync('tests/e2e/ejemplo_requisitos.txt', 'utf8'))
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')
  await w.getByRole('button', { name: /Generar flashcards/ }).click()
  await w.waitForSelector('.card-wrap')
  await w.getByRole('tab', { name: 'Examen' }).click()
  await w.getByRole('button', { name: /Generar examen/ }).click()
  await w.waitForSelector('.examen')
  await w.locator('.opcion').first().click()
  await w.getByRole('button', { name: /Confirmar respuesta/ }).click()
  await w.waitForTimeout(800)
  const original = cuadernos()[0]

  // 1. Exportar desde el menú contextual del Kárdex
  await w.locator('.k-list li button').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: /Exportar cuaderno/ }).click()
  for (let i = 0; i < 20 && !existsSync(esperado); i++) await w.waitForTimeout(200)
  if (!existsSync(esperado)) fallo('No se creó el archivo .documentor.json')
  const paquete = JSON.parse(readFileSync(esperado, 'utf8'))
  if (paquete.formato !== 'documentor-cuaderno' || paquete.version !== 1) fallo(`Formato inesperado: ${paquete.formato} v${paquete.version}`)
  if (paquete.cuaderno.id !== original.id) fallo('El archivo exportado no contiene el cuaderno')
  await foto('01-exportado')
  ok('exportar', { archivo: esperado.split(/[\\/]/).pop(), app: paquete.app, flashcards: paquete.cuaderno.flashcards.length, examen: paquete.cuaderno.examen.length })

  // 2. Importar el mismo archivo: id repetido → copia «(importado)»
  await w.locator('.k-importar').click()
  await w.waitForFunction(() => document.querySelectorAll('.k-list li').length >= 2, null, { timeout: 8000 })
  await w.waitForTimeout(600)
  await foto('02-importado')
  const lista = cuadernos()
  const copia = lista.find((c) => c.id !== original.id)
  if (lista.length !== 2 || !copia) fallo(`Se esperaban 2 cuadernos y hay ${lista.length}`)
  if (!/\(importado\)/.test(copia.titulo)) fallo(`Título de la copia: ${copia.titulo}`)
  if (copia.flashcards.length !== original.flashcards.length || copia.examen.length !== original.examen.length) fallo('La copia no conserva el material')
  ok('importar', { titulo: copia.titulo, idNuevo: copia.id !== original.id, flashcards: copia.flashcards.length, examen: copia.examen.length, abierto: await w.locator('.cap-title, h1, .titulo').first().innerText().catch(() => '') })

  // 3. Archivo inválido: mensaje de error, sin crear cuadernos
  await app.evaluate(({ dialog }, ruta) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [ruta] }) }, join(process.cwd(), 'package.json'))
  await w.locator('.k-importar').click()
  await w.waitForSelector('[data-sonner-toast]:has-text("No se pudo")', { timeout: 6000 })
  await foto('03-archivo-invalido')
  if (cuadernos().length !== 2) fallo('Un archivo inválido creó un cuaderno')
  ok('archivo-invalido', await w.locator('[data-sonner-toast]:has-text("No se pudo")').first().innerText())
  // El aviso de error esperado no cuenta como fallo del recorrido
  resultado.errores = resultado.errores.filter((e) => !/importar|cuaderno de DocuMentor|formato/i.test(e))
  resultado.ok = true
} catch (e) {
  resultado.ok = false
  resultado.errores.push(String(e?.message ?? e))
  await foto('zz-error').catch(() => {})
} finally {
  resultado.capturas = salida
  console.log(JSON.stringify(resultado, null, 1))
  await app.close().catch(() => {})
  process.exit(resultado.ok && !resultado.errores.length ? 0 : 1)
}
