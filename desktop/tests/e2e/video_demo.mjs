// Video de demostración (≤ 5 min) de la app real con el simulador local: recorre los flujos principales con
// subtítulos y lo guarda en WebM. Usa un perfil temporal (no toca tus cuadernos) y sin nube.
// Requisitos: npm run build y el ffmpeg de Playwright (npx playwright-core install ffmpeg).
// Uso: node tests/e2e/video_demo.mjs <salida.webm> [texto.txt]
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const salida = process.argv[2] ?? join(tmpdir(), 'DocuMentor_demo.webm')
const texto = readFileSync(process.argv[3] ?? 'tests/datos/hilos.txt', 'utf8')
const raizPw = join(process.env.LOCALAPPDATA ?? '', 'ms-playwright')
const carpetaFf = existsSync(raizPw) ? readdirSync(raizPw).find((d) => d.startsWith('ffmpeg')) : null
const ffmpeg = process.env.FFMPEG ?? (carpetaFf ? join(raizPw, carpetaFf, 'ffmpeg-win64.exe') : 'ffmpeg')
const perfil = mkdtempSync(join(tmpdir(), 'documentor-video-'))
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const exe = process.env.DM_EXE ?? 'node_modules/electron/dist/electron.exe'
const proceso = spawn(exe, [...(process.env.DM_EXE ? [] : ['.']), '--remote-debugging-port=9341'], { env, stdio: 'ignore' })
const ANCHO = 1440, ALTO = 860, FPS = 12

let navegador
for (let i = 0; i < 40 && !navegador; i++) {
  await new Promise((r) => setTimeout(r, 500))
  navegador = await chromium.connectOverCDP('http://127.0.0.1:9341').catch(() => null)
}
let w
for (let i = 0; i < 40 && !w; i++) {
  w = navegador.contexts()[0]?.pages().find((p) => !p.url().startsWith('devtools'))
  if (!w) await new Promise((r) => setTimeout(r, 250))
}
await w.setViewportSize({ width: ANCHO, height: ALTO }).catch(() => {})
const pausa = (ms) => w.waitForTimeout(ms)

// ---------------------------------------------------------------- subtítulos (solo para el video)
async function subtitulo(textoSub, ms = 2600) {
  await w.evaluate((t) => {
    let d = document.getElementById('dm-video-sub')
    if (!d) {
      d = document.createElement('div')
      d.id = 'dm-video-sub'
      d.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:80%;z-index:2147483647;' +
        'background:rgba(15,23,42,.92);color:#fff;font:600 19px/1.35 "Segoe UI",sans-serif;padding:12px 22px;border-radius:12px;' +
        'box-shadow:0 8px 30px rgba(0,0,0,.35);pointer-events:none;text-align:center;transition:opacity .25s'
      document.body.appendChild(d)
    }
    d.textContent = t
    d.style.opacity = t ? '1' : '0'
  }, textoSub)
  if (ms) await pausa(ms)
}
async function portada(titulo, sub, ms = 4000) {
  await w.evaluate(([t, s]) => {
    const d = document.createElement('div')
    d.id = 'dm-video-portada'
    d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#253754;color:#EDE8E4;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:14px;font-family:"Segoe UI",sans-serif;text-align:center'
    d.innerHTML = `<div style="font:700 46px 'Century Gothic','Segoe UI'">${t}</div><div style="font:400 22px 'Segoe UI';color:#D89C6C;max-width:70%">${s}</div>`
    document.body.appendChild(d)
  }, [titulo, sub])
  await pausa(ms)
  await w.evaluate(() => document.getElementById('dm-video-portada')?.remove())
}

// ---------------------------------------------------------------- grabación por CDP
const cuadros = []
const cdp = await w.context().newCDPSession(w)
cdp.on('Page.screencastFrame', async (f) => {
  cuadros.push({ t: Date.now(), datos: Buffer.from(f.data, 'base64') })
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
})
await w.waitForSelector('.welcome')
await w.waitForSelector('.tour', { timeout: 5000 }).catch(() => {})
await w.keyboard.press('Escape')
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 82, maxWidth: ANCHO, maxHeight: ALTO, everyNthFrame: 1 })
const inicio = Date.now()
const pasos = []
const marca = (nombre) => pasos.push({ nombre, segundo: Math.round((Date.now() - inicio) / 1000) })

try {
  await portada('DocuMentor v2.2.1', 'Documentos TXT y PDF convertidos en material de estudio · demostración con el simulador local (sin Internet ni API key)')

  marca('Cargar documento')
  await subtitulo('1 · Cargar un documento: «Pegar texto» (también se puede abrir o arrastrar un TXT o PDF)')
  await w.getByRole('button', { name: 'Pegar texto' }).first().click()
  await w.locator('dialog textarea').fill(texto)
  await pausa(1500)
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')
  await subtitulo('El texto queda como fuente del cuaderno, que se guarda solo en el equipo', 3000)

  marca('Flashcards')
  await subtitulo('2 · Flashcards: se elige estilo y dificultad y se generan con un clic')
  await w.locator('.preset-campo select').nth(0).selectOption('feynman').catch(() => {})
  await pausa(800)
  await w.getByRole('button', { name: /Generar flashcards/ }).click()
  await w.waitForSelector('.card-wrap', { timeout: 20000 })
  await w.getByRole('button', { name: 'Ampliar resultados' }).click().catch(() => {})
  await pausa(600)
  await subtitulo('Barra espaciadora: voltear la tarjeta · flechas: siguiente · E: editar en línea', 1800)
  await w.locator('.card-wrap').first().focus().catch(() => {})
  for (let i = 0; i < 3; i++) {
    await w.keyboard.press(' '); await pausa(1800)
    await w.keyboard.press('ArrowRight'); await pausa(1200)
  }

  marca('Examen')
  await subtitulo('3 · Examen con tres tipos de reactivo: opción múltiple, verdadero/falso y respuesta abierta')
  await w.getByRole('tab', { name: 'Examen' }).click()
  await w.waitForSelector('.chip-toggle')
  for (const nombre of [/Verdadero/, /Respuesta abierta/]) { await w.locator('.chip-toggle', { hasText: nombre }).click(); await pausa(500) }
  await w.getByRole('button', { name: /Generar examen/ }).click()
  await w.waitForSelector('.examen', { timeout: 20000 })
  await subtitulo('Cada respuesta recibe retroalimentación inmediata con su justificación', 0)
  const n = await w.locator('.examen-progreso i').count()
  // Respuestas del cuaderno guardado: casi todas correctas y una fallada a propósito para ver la retroalimentación
  await pausa(1500)
  const dirCuadernos = join(perfil, '.documentor', 'cuadernos')
  const archivo = readdirSync(dirCuadernos).find((f) => f.endsWith('.json'))
  const examen = archivo ? JSON.parse(readFileSync(join(dirCuadernos, archivo), 'utf8')).examen ?? [] : []
  let fallada = false
  for (let i = 0; i < n; i++) {
    await pausa(1300)
    const p = examen[i]
    if (await w.locator('#respuesta-abierta').count()) {
      await subtitulo('Respuesta abierta: el simulador la evalúa por conceptos clave del documento', 0)
      await w.locator('#respuesta-abierta').fill(p?.respuestaModelo ?? 'Un hilo es la unidad más pequeña de procesamiento; varios hilos ejecutan tareas al mismo tiempo.')
      await pausa(1200)
      await w.keyboard.press('Control+Enter')
      await w.waitForSelector(i < n - 1 ? '.abierta.evaluada' : '.abierta.evaluada, .resultado', { timeout: 15000 })
    } else {
      let indice = p && p.correcta >= 0 ? p.correcta : 0
      if (!fallada && i >= 1 && p?.opciones?.length === 4) { indice = (indice + 1) % 4; fallada = true }
      if (await w.locator('.opciones.vf').count()) await w.keyboard.press(indice === 0 ? 'v' : 'f')
      else await w.keyboard.press(String(indice + 1))
      await pausa(600); await w.keyboard.press('Enter')
    }
    await pausa(1800)
    if (i < n - 1) { await w.getByRole('button', { name: /Siguiente pregunta/ }).waitFor(); await w.keyboard.press('Enter') }
  }
  await w.waitForSelector('.resultado')
  await subtitulo('Resultado: calificación, aciertos y opción de repetir solo las falladas', 4000)

  marca('Mapa mental e infografía')
  await subtitulo('4 · Mapa mental generado del documento (zoom, arrastre y exportación a PNG)')
  await w.getByRole('tab', { name: 'Mapa mental' }).click()
  let b = w.getByRole('button', { name: /Generar/ }).first()
  if (await b.count()) await b.click()
  await pausa(4500)
  await subtitulo('5 · Infografía: datos clave, bloques y conclusión (exportable a PNG o PDF)')
  await w.getByRole('tab', { name: 'Infografía' }).click()
  b = w.getByRole('button', { name: /Generar/ }).first()
  if (await b.count()) await b.click()
  await pausa(4500)

  await w.getByRole('button', { name: 'Mostrar paneles' }).click().catch(() => {})
  await pausa(800)
  marca('Asistente')
  await subtitulo('6 · Asistente del cuaderno: resumen de las fuentes')
  await w.getByRole('button', { name: /Resumir fuentes/ }).click()
  await w.waitForSelector('.as-resumen', { timeout: 15000 }).catch(() => {})
  await pausa(4500)
  await subtitulo('…y preguntas sobre el documento, respondidas con citas del texto')
  await w.getByRole('tab', { name: 'Preguntar' }).click()
  const campo = w.locator('.asistente textarea, .asistente input[type="text"]').first()
  await campo.fill('¿Qué es un hilo?')
  await pausa(900)
  await w.keyboard.press('Enter')
  await pausa(5000)

  marca('Mi Progreso')
  await subtitulo('7 · Mi Progreso: racha, promedios y actividad de todos los cuadernos')
  await w.getByRole('button', { name: 'Mi Progreso' }).click()
  await w.waitForSelector('dialog[open] .progreso', { timeout: 8000 })
  await pausa(4500)
  await w.keyboard.press('Escape')

  marca('Configuración')
  await subtitulo('8 · Configuración: temas, OpenRouter (solo modelos gratuitos) e IA local con Ollama')
  await w.getByRole('button', { name: 'Configuración' }).click()
  await w.waitForSelector('dialog[open] .temas')
  await pausa(1500)
  await w.locator('.tema.pizarra').click().catch(() => {})
  await pausa(2000)
  const ollama = w.getByRole('switch', { name: /Usar Ollama/ })
  if (await ollama.count()) { await ollama.scrollIntoViewIfNeeded(); await pausa(2500) }
  await w.keyboard.press('Escape')
  await pausa(1500)

  marca('Kárdex')
  await subtitulo('9 · Kárdex: los cuadernos quedan guardados y se pueden exportar, importar y respaldar en la nube con una cuenta opcional', 5000)

  await portada('Resultado', 'Un documento → flashcards, examen calificado, mapa mental, infografía, resumen y respuestas. Todo funciona sin Internet; con API key o Ollama se usa IA real.', 5000)
  marca('Fin')
} catch (e) {
  console.error('FALLO:', e.message)
  process.exitCode = 1
} finally {
  await cdp.send('Page.stopScreencast').catch(() => {})
  const fin = Date.now()
  await navegador?.close().catch(() => {})
  proceso.kill()
  // Cuadros a tiempo constante: cada instante usa el último cuadro recibido
  const ff = spawn(ffmpeg, ['-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', 'pipe:0', '-y', '-an',
    '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-pix_fmt', 'yuv420p', salida], { stdio: ['pipe', 'inherit', 'inherit'] })
  let j = 0
  for (let t = cuadros[0]?.t ?? inicio; t <= fin; t += 1000 / FPS) {
    while (j + 1 < cuadros.length && cuadros[j + 1].t <= t) j++
    if (cuadros[j] && !ff.stdin.write(cuadros[j].datos)) await new Promise((r) => ff.stdin.once('drain', r))
  }
  ff.stdin.on('error', () => {})
  ff.stdin.end()
  await new Promise((r) => ff.on('close', r))
  console.log(JSON.stringify({ salida, duracionSegundos: Math.round((fin - inicio) / 1000), cuadros: cuadros.length, pasos }, null, 1))
}
