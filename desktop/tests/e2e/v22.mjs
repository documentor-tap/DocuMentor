// Recorrido de la v2.2 en la app real (perfil temporal, sin nube, sin API key, simulador local):
// preset (estilo y dificultad), examen con opción múltiple + V/F + respuesta abierta (evaluación local),
// atajos de teclado en flashcards (E editar en línea), Mi Progreso y los tres temas.
// Uso: node tests/e2e/v22.mjs <carpeta-capturas> tests/e2e/ejemplo_requisitos.txt
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-v22-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const texto = readFileSync(process.argv[3] ?? 'tests/e2e/ejemplo_requisitos.txt', 'utf8')
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const exe = process.env.DM_EXE ?? 'node_modules/electron/dist/electron.exe'
const proceso = spawn(exe, [...(process.env.DM_EXE ? [] : ['.']), '--remote-debugging-port=9335'], { env, stdio: 'ignore' })
const resultado = { pasos: [], errores: [] }
const ok = (paso, detalle = true) => resultado.pasos.push({ paso, detalle })
const fallo = (msg) => { throw new Error(msg) }

let navegador
for (let i = 0; i < 40 && !navegador; i++) {
  await new Promise((r) => setTimeout(r, 500))
  navegador = await chromium.connectOverCDP('http://127.0.0.1:9335').catch(() => null)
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

try {
  await w.waitForSelector('.welcome')
  await w.waitForSelector('.tour', { timeout: 5000 })
  await w.keyboard.press('Escape')
  await w.waitForSelector('.tour', { state: 'detached' })
  await w.getByRole('button', { name: 'Pegar texto' }).first().click()
  await w.locator('dialog textarea').fill(texto)
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')

  // 1. Flashcards con preset Feynman + introductorio; E abre el editor en línea
  await w.waitForSelector('.preset-bar')
  await w.locator('.preset-campo select').nth(0).selectOption('feynman')
  await w.locator('.preset-campo select').nth(1).selectOption('introductorio')
  await w.getByRole('button', { name: /Generar flashcards/ }).click()
  await w.waitForSelector('.card-wrap')
  await w.locator('.card-wrap').first().focus().catch(() => {})
  await w.keyboard.press('e')
  await w.waitForSelector('.fc-editor', { timeout: 3000 })
  await foto('01-flashcard-editor-en-linea')
  await w.keyboard.press('Escape')
  await w.waitForSelector('.fc-editor', { state: 'detached' })
  await w.keyboard.press(' ')
  await w.keyboard.press('3')
  await foto('02-flashcards-atajos')
  ok('flashcards', { atajos: await w.locator('.atajos-barra').innerText().catch(() => '(sin barra)') })

  // 2. Examen con los tres tipos de reactivo
  await w.getByRole('tab', { name: 'Examen' }).click()
  await w.waitForSelector('.chip-toggle')
  for (const nombre of [/Verdadero/, /Respuesta abierta/]) await w.locator('.chip-toggle', { hasText: nombre }).click()
  await foto('03-preset-examen')
  await w.getByRole('button', { name: /Generar examen/ }).click()
  await w.waitForSelector('.examen')
  const n = await w.locator('.examen-progreso i').count()
  const tipos = { opcion: 0, vf: 0, abierta: 0 }
  for (let i = 0; i < n; i++) {
    if (await w.locator('#respuesta-abierta').count()) {
      tipos.abierta++
      await w.locator('#respuesta-abierta').fill('Los requisitos funcionales describen servicios del sistema y la validación revisa que sean correctos antes del mantenimiento.')
      await w.keyboard.press('Control+Enter')
      // Si es la última pregunta, al confirmarla aparece directo el resultado del examen
      await w.waitForSelector(i < n - 1 ? '.abierta.evaluada' : '.abierta.evaluada, .resultado', { timeout: 15000 })
      if (tipos.abierta === 1) await foto('05-abierta-evaluada')
    } else if (await w.locator('.opciones.vf').count()) {
      tipos.vf++
      await w.keyboard.press('v')
      await w.keyboard.press('Enter')
      if (tipos.vf === 1) await foto('04-vf-respondida')
    } else {
      tipos.opcion++
      await w.keyboard.press(String((i % 4) + 1))
      await w.keyboard.press('Enter')
    }
    // Al confirmar la última, el resultado aparece solo
    if (i < n - 1) { await w.getByRole('button', { name: /Siguiente pregunta/ }).waitFor(); await w.keyboard.press('Enter') }
  }
  if (!tipos.vf || !tipos.abierta) fallo(`Faltan tipos de reactivo: ${JSON.stringify(tipos)}`)
  await w.waitForSelector('.resultado')
  await foto('06-examen-resultado')
  ok('examen', { total: n, tipos })

  // 3. Mi Progreso
  await w.getByRole('button', { name: 'Mi Progreso' }).click()
  await w.waitForSelector('dialog[open] .progreso', { timeout: 8000 })
  await w.waitForTimeout(400) // termina la animación de entrada
  await foto('07-mi-progreso')
  ok('mi-progreso', { kpis: await w.locator('.kpi-valor').allInnerTexts(), filas: await w.locator('.progreso-tabla tbody tr').count() })
  await w.keyboard.press('Escape')

  // 4. Temas: pizarra (oscuro) y terracota con el examen a la vista
  for (const tema of ['pizarra', 'terracota']) {
    await w.getByRole('button', { name: 'Configuración' }).click()
    await w.waitForSelector('dialog[open] .temas')
    await w.locator(`.tema.${tema}`).click()
    await w.keyboard.press('Escape')
    await w.waitForTimeout(400)
    await w.getByRole('button', { name: 'Mi Progreso' }).click()
    await w.waitForSelector('dialog[open] .progreso')
    await w.waitForTimeout(400)
    await foto(`08-progreso-${tema}`)
    await w.keyboard.press('Escape')
  }
  ok('temas')

  const archivo = readdirSync(join(perfil, '.documentor', 'cuadernos')).find((f) => f.endsWith('.json'))
  const c = JSON.parse(readFileSync(join(perfil, '.documentor', 'cuadernos', archivo), 'utf8'))
  ok('cuaderno', { preset: c.preset, tipos: c.examen.map((p) => p.tipo ?? 'opcion'), abiertasEvaluadas: c.examen.filter((p) => p.evaluacion).length })
  if (!c.preset || c.preset.estilo !== 'feynman') fallo('El preset no se guardó en el cuaderno')
  resultado.ok = true
} catch (e) {
  resultado.ok = false
  resultado.errores.push(String(e?.message ?? e))
  await foto('zz-error').catch(() => {})
} finally {
  resultado.capturas = salida
  console.log(JSON.stringify(resultado, null, 1))
  await navegador?.close().catch(() => {})
  proceso.kill()
  process.exit(resultado.ok && !resultado.errores.length ? 0 : 1)
}
