// Recorrido de humo: abre la app real con un perfil temporal, crea un cuaderno, genera con el
// simulador local los 4 modos, responde el examen y toma capturas. No toca ~/.documentor del usuario.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-e2e-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const texto = readFileSync(process.argv[3], 'utf8')
// DM_EXE permite probar el ejecutable empaquetado (dist/win-unpacked/DocuMentor.exe)
const exe = process.env.DM_EXE ?? 'node_modules/electron/dist/electron.exe'
const proceso = spawn(exe, [...(process.env.DM_EXE ? [] : ['.']), '--remote-debugging-port=9333'], { env, stdio: 'inherit' })
let navegador
for (let i = 0; i < 40 && !navegador; i++) {
  await new Promise((ok) => setTimeout(ok, 500))
  navegador = await chromium.connectOverCDP('http://127.0.0.1:9333').catch(() => null)
}
let w
for (let i = 0; i < 40 && !w; i++) {
  w = navegador.contexts()[0]?.pages().find((p) => !p.url().startsWith('devtools'))
  if (!w) await new Promise((ok) => setTimeout(ok, 250))
}
await w.setViewportSize({ width: 1440, height: 860 }).catch(() => {})
const foto = (n) => w.screenshot({ path: join(salida, `${n}.png`) })
const errores = []
w.on('pageerror', (e) => errores.push(e.message))
w.on('console', (m) => m.type() === 'error' && errores.push(m.text()))

await w.waitForSelector('.welcome')
// v2.1: en un perfil nuevo el tutorial se abre solo; se cierra con Esc y no vuelve a aparecer
await w.waitForSelector('.tour', { timeout: 5000 })
await w.keyboard.press('Escape')
await w.waitForSelector('.tour', { state: 'detached' })
// Vigía de avisos: cualquier toast de error («No se pudo…») cuenta como fallo del recorrido
await w.evaluate(() => {
  window.__avisos = []
  new MutationObserver(() => document.querySelectorAll('[data-sonner-toast]').forEach((t) => {
    const x = t.innerText.replace(/\s+/g, ' ').trim()
    if (x && !window.__avisos.includes(x)) window.__avisos.push(x)
  })).observe(document.body, { subtree: true, childList: true })
})
await foto('01-bienvenida')
await w.getByRole('button', { name: 'Pegar texto' }).first().click()
await w.locator('dialog textarea').fill(texto)
await w.getByRole('button', { name: 'Usar este texto' }).click()
await w.waitForSelector('.doc-text')
await w.waitForFunction(() => document.querySelector('.cap-title b:nth-of-type(2)')?.textContent !== '0')
await foto('02-cuaderno-vacio')
await w.getByRole('button', { name: /Generar flashcards/ }).click()
await w.waitForSelector('.card-wrap')
await w.waitForTimeout(400)
await foto('03-flashcards')
await w.locator('.card').click()
await w.waitForTimeout(450)
await foto('04-flashcard-volteada')
// Autoevaluación: 1 = Difícil (avanza sola), luego Espacio + 3 = Fácil
await w.keyboard.press('1')
await w.waitForFunction(() => document.querySelector('.card-nav .pos b')?.textContent === '2')
await w.keyboard.press(' ')
await w.keyboard.press('3')
await w.getByRole('tab', { name: /Pendientes/ }).click()
await w.waitForTimeout(300)
await foto('04a-pendientes')
const pendientesAntes = await w.locator('.fc-filtro [aria-selected="true"] .num').innerText()
for (let i = 0; i < 40 && !(await w.locator('.fc-listo').count()); i++) {
  await w.keyboard.press(' ')
  await w.keyboard.press('3')
  await w.waitForTimeout(60)
}
await w.waitForSelector('.fc-listo')
await foto('04a2-sin-pendientes')
await w.getByRole('button', { name: 'Ver todas' }).click()
await w.waitForSelector('.card-wrap')
// Paneles plegables: fuentes cerradas desde el botón de Estudio y cuadernos en franja
await w.getByRole('button', { name: 'Ocultar fuentes' }).click()
await w.waitForTimeout(300)
await foto('04b-sin-fuentes')
await w.keyboard.press('Control+B')
await w.waitForSelector('.kardex.plegado')
await w.waitForTimeout(300)
await foto('04c-kardex-plegado')
await w.locator('.fuentes-btn').click()
await w.waitForSelector('.fuentes')
await w.waitForTimeout(300)
await foto('04d-fuentes-desde-estudio')
await w.getByRole('button', { name: /Mostrar cuadernos/ }).click()
await w.waitForSelector('.kardex:not(.plegado)')
await w.getByRole('tab', { name: 'Examen' }).click()
await w.getByRole('button', { name: /Generar examen/ }).click()
await w.waitForSelector('.examen')
await foto('05-examen')
const n = await w.locator('.examen-progreso i').count()
let justificacionesVistas = 0
for (let i = 0; i < n; i++) {
  await w.locator('.opcion').nth(i % 4).click()
  await w.getByRole('button', { name: 'Confirmar respuesta' }).click()
  if (i === 0) await foto('06-examen-respondida')
  if (await w.locator('.justificacion').count()) { justificacionesVistas++; if (justificacionesVistas === 1) await foto('06b-justificacion') }
  if (i < n - 1) await w.getByRole('button', { name: 'Siguiente pregunta' }).click()
}
await w.waitForSelector('.resultado')
await foto('07-examen-resultado')
// Repetir solo las falladas: un intento propio con su total
const botonFalladas = w.getByRole('button', { name: /Repetir solo las falladas/ })
const falladas = (await botonFalladas.count()) ? Number((await botonFalladas.innerText()).match(/\((\d+)\)/)[1]) : 0
if (falladas) {
  await botonFalladas.click()
  await w.waitForSelector('.examen-repaso')
  await foto('07b-repaso-falladas')
  for (let i = 0; i < falladas; i++) {
    await w.locator('.opcion').first().click()
    await w.getByRole('button', { name: 'Confirmar respuesta' }).click()
    if (i < falladas - 1) await w.getByRole('button', { name: 'Siguiente pregunta' }).click()
  }
  await w.waitForSelector('.resultado')
  await foto('07c-repaso-resultado')
}
await w.getByRole('tab', { name: 'Mapa mental' }).click()
await w.getByRole('button', { name: /Generar mapa mental/ }).click()
await w.waitForSelector('.mapa-lienzo svg g')
await w.waitForTimeout(400)
await foto('08-mapa')
await w.getByRole('tab', { name: 'Infografía' }).click()
await w.getByRole('button', { name: /Generar infografía/ }).click()
await w.waitForSelector('.info-hoja')
await foto('09-infografia')
// Módulo Asistente (análisis local: el recorrido corre sin API key)
const asistente = w.locator('.asistente')
if (await asistente.evaluate((e) => e.classList.contains('plegado'))) await asistente.getByRole('button', { name: /Mostrar el asistente/ }).click()
await w.getByRole('button', { name: /Resumir fuentes/ }).click()
await w.waitForSelector('.as-resumen')
await foto('09b-asistente-resumen')
await w.getByRole('button', { name: /Sugerir nombre/ }).click()
await w.waitForSelector('.as-sugerencia')
const tituloSugerido = (await w.locator('.as-sug-texto').innerText()).replace('Nombre sugerido', '').trim()
await foto('09c-asistente-nombre')
await w.locator('.as-sugerencia').getByRole('button', { name: 'Usar' }).click()
await w.waitForFunction((t) => [...document.querySelectorAll('.k-row .t')].some((e) => e.textContent === t), tituloSugerido)
await w.getByRole('tab', { name: /Preguntar/ }).click()
await w.locator('.as-chip').first().click()
await w.waitForSelector('.as-msg.asistente .as-burbuja')
await w.getByLabel('Pregunta para el asistente').fill('¿Qué dice sobre la mitocondria?')
await w.keyboard.press('Enter')
await w.waitForFunction(() => document.querySelectorAll('.as-msg.asistente .as-burbuja').length >= 2)
await w.waitForTimeout(300)
await foto('09d-asistente-chat')
// Plegar y volver a abrir con Ctrl J
await w.keyboard.press('Control+J')
await w.waitForSelector('.asistente.plegado')
await foto('09e-asistente-plegado')
await w.keyboard.press('Control+J')
await w.waitForSelector('.asistente.abierto')
const asistentePlegable = true
const respuestasChat = await w.locator('.as-msg.asistente .as-burbuja').allInnerTexts()
await w.keyboard.press('Control+K')
await w.waitForSelector('.palette')
await foto('10-paleta')
await w.keyboard.press('Escape')
await w.getByRole('button', { name: 'Configuración' }).click()
await w.waitForSelector('dialog[open] .temas')
await foto('11-configuracion')
await w.getByRole('radio', { name: /Claro/ }).click()
await w.keyboard.press('Escape')
await w.waitForTimeout(400)
await w.getByRole('tab', { name: 'Flashcards' }).click()
await w.waitForTimeout(300)
await foto('12-claro')
await w.waitForTimeout(1200)
const avisos = await w.evaluate(() => window.__avisos)
errores.push(...avisos.filter((a) => /No se pudo|EPERM|Error/i.test(a)))
const cuadernos = readdirSync(join(perfil, '.documentor', 'cuadernos'))
const datos = cuadernos.filter((f) => f !== 'indice.json').map((f) => JSON.parse(readFileSync(join(perfil, '.documentor', 'cuadernos', f), 'utf8')))
console.log(JSON.stringify({
  archivos: cuadernos,
  flashcards: datos[0]?.flashcards.length, examen: datos[0]?.examen.length, intentos: datos[0]?.intentos,
  niveles: datos[0]?.flashcards.map((f) => f.nivel ?? '-').join(','), pendientesAntes, falladas, rondaExamen: datos[0]?.rondaExamen,
  justificadas: datos[0]?.examen.filter((p) => p.justificacion).length, justificacionesVistas, ejemplosJustificacion: datos[0]?.examen.slice(0, 4).map((p) => `${p.enunciado.slice(0, 60)} => ${p.opciones[p.correcta]} | ${(p.justificacion ?? '-').slice(0, 110)}`),
  mapa: !!datos[0]?.mapaMental, infografia: !!datos[0]?.infografia,
  titulo: datos[0]?.titulo, tituloSugerido, asistentePlegable,
  resumen: datos[0]?.asistente?.resumen?.texto?.slice(0, 160), ideas: datos[0]?.asistente?.resumen?.ideas?.length,
  chat: datos[0]?.asistente?.chat?.map((m) => `${m.rol}: ${m.texto.slice(0, 140)}`), respuestasChat: respuestasChat.length,
  avisos: avisos.length, errores, capturas: salida
}, null, 1))
await navegador.close().catch(() => {})
proceso.kill()
