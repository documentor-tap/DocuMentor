// Doku, la mascota (v2.3), en la app real (perfil temporal, sin nube, sin API key, simulador local):
// aparece, sigue el cursor con los ojos, se arrastra y recuerda su lugar, salta de panel con doble clic,
// se aplasta y alegra al tocarlo, rebota mientras la IA genera, celebra una racha de 3 flashcards,
// se mueve con el teclado, cambia de tamaño y se oculta desde Configuración (pestaña Diseño).
// Uso: node tests/e2e/doku.mjs <carpeta-capturas> tests/e2e/ejemplo_requisitos.txt
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-doku-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const texto = readFileSync(process.argv[3] ?? 'tests/e2e/ejemplo_requisitos.txt', 'utf8')
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const exe = process.env.DM_EXE ?? 'node_modules/electron/dist/electron.exe'
const proceso = spawn(exe, [...(process.env.DM_EXE ? [] : ['.']), '--remote-debugging-port=9341'], { env, stdio: 'ignore' })
const resultado = { pasos: [], errores: [] }
const ok = (paso, detalle = true) => resultado.pasos.push({ paso, detalle })
const fallo = (msg) => { throw new Error(msg) }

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
const foto = (n) => w.screenshot({ path: join(salida, `${n}.png`) })
w.on('pageerror', (e) => resultado.errores.push(e.message))
w.on('console', (m) => m.type() === 'error' && resultado.errores.push(m.text()))
const doku = () => w.locator('[data-doku]')
const caja = async () => { const b = await doku().boundingBox(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width) } }
const clases = () => doku().getAttribute('class')

try {
  await w.waitForSelector('.welcome')
  await w.waitForSelector('.tour', { timeout: 5000 }).catch(() => {})
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: 'Pegar texto' }).first().click()
  await w.locator('dialog textarea').fill(texto)
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')

  // 1. Aparece, pequeño (56 px) y con las 10 capas disponibles
  await doku().waitFor()
  const b0 = await caja()
  if (b0.w > 64) fallo(`Doku mide ${b0.w}px`)
  ok('visible', b0)
  await foto('01-doku')

  // 2. Los ojos siguen al cursor
  await w.mouse.move(b0.x + 400, b0.y - 300)
  await w.waitForTimeout(250)
  const t = await w.locator('.doku-pupila').evaluate((e) => e.style.transform)
  if (!/translate\(/.test(t) || t === 'translate(0px, 0px)') fallo('las pupilas no se movieron: ' + t)
  ok('ojos siguen el cursor', t)

  // 3. Arrastrar y soltar: se queda donde lo dejo y lo recuerda
  await w.mouse.move(b0.x + 28, b0.y + 28)
  await w.mouse.down()
  await w.mouse.move(b0.x + 28 + 300, b0.y + 28 - 250, { steps: 12 })
  if (!(await clases()).includes('doku-arrastrando')) fallo('no entró en modo arrastre')
  await w.mouse.up()
  const b1 = await caja()
  if (Math.abs(b1.x - (b0.x + 300)) > 3 || Math.abs(b1.y - (b0.y - 250)) > 3) fallo(`quedó en ${JSON.stringify(b1)}`)
  const guardado = await w.evaluate(() => localStorage.getItem('dm-doku-pos'))
  if (!guardado) fallo('no guardó la posición')
  ok('arrastrado', { b1, guardado })
  await foto('02-arrastrado')

  // 4. Clic: se aplasta y se pone feliz
  await w.mouse.click(b1.x + 28, b1.y + 28)
  await w.waitForTimeout(40)
  const c1 = await clases()
  if (!c1.includes('doku-feliz')) fallo('no se alegró al tocarlo: ' + c1)
  ok('clic feliz', c1)
  await doku().screenshot({ path: join(salida, '03b-feliz-cerca.png') })
  await foto('03-feliz')
  await w.waitForTimeout(1800)

  // 5. Doble clic: salta a la esquina de un panel
  await w.mouse.dblclick(b1.x + 28, b1.y + 28)
  await w.waitForTimeout(800)
  const b2 = await caja()
  const panel = await w.evaluate(({ x, y }) => ['.col.estudio', '.col.asistente', '.col.kardex', '.col.fuentes'].find((s) => {
    const r = document.querySelector(s)?.getBoundingClientRect(); return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
  }), { x: b2.x + 28, y: b2.y + 28 })
  if (!panel) fallo('el doble clic no lo llevó a un panel')
  ok('doble clic → panel', { b2, panel })
  await w.mouse.dblclick(b2.x + 28, b2.y + 28)
  await w.waitForTimeout(800)
  const b3 = await caja()
  if (b3.x === b2.x && b3.y === b2.y) fallo('el segundo doble clic no lo cambió de panel')
  ok('segundo doble clic', b3)
  await foto('04-panel')

  // 6. Teclado: flechas
  await doku().focus()
  await w.keyboard.press('ArrowLeft')
  const b4 = await caja()
  if (b4.x !== b3.x - 16) fallo(`flecha: ${b3.x} → ${b4.x}`)
  ok('flechas', b4)

  // 7. Mientras la IA genera, rebota; al terminar se alegra (se registran todas las clases que toma Doku)
  const vigilar = () => w.evaluate(() => {
    window.__doku = new Set()
    const el = document.querySelector('[data-doku]')
    new MutationObserver(() => el.classList.forEach((c) => window.__doku.add(c))).observe(el, { attributes: true, attributeFilter: ['class'] })
  })
  const vistas = () => w.evaluate(() => [...window.__doku])
  await vigilar()
  await w.getByRole('button', { name: /Generar flashcards/i }).first().click()
  const dlg = w.locator('dialog[open]')
  if (await dlg.count()) await dlg.getByRole('button', { name: /^Generar/ }).last().click()
  await w.waitForTimeout(2500)
  const v7 = await vistas()
  ok('pensando y listo', v7)
  if (!v7.includes('doku-feliz')) fallo('no se alegró al terminar la generación')

  // 8. Racha de 3 flashcards «Bien»: se alegra (2 aciertos no bastan)
  await w.waitForTimeout(1800)
  await vigilar()
  await w.evaluate(() => (document.activeElement)?.blur?.())
  const pendientes = () => w.getByText(/Pendientes o difíciles/).first().innerText()
  const p0 = await pendientes()
  for (let i = 0; i < 3; i++) {
    await w.keyboard.press('Space'); await w.waitForTimeout(150)
    await w.keyboard.press('2'); await w.waitForTimeout(150)
  }
  const p1 = await pendientes()
  if (p0 === p1) fallo(`no se calificaron tarjetas (${p0})`)
  const racha = (await vistas()).includes('doku-feliz')
  ok('racha de 3', { racha, antes: p0, despues: p1 })
  if (!racha) fallo('no celebró la racha de 3')
  await foto('05-racha')

  // 9. Configuración: ocultar y volver a mostrar
  await w.keyboard.press('Control+,')
  await w.getByRole('tab', { name: 'Diseño' }).click()
  await w.waitForSelector('#doku-titulo')
  // Tamaño: Grande (72 px) y de regreso a Mediano (56 px)
  await w.getByRole('radio', { name: 'Grande' }).click()
  await w.waitForTimeout(150)
  const grande = await caja()
  await w.getByRole('radio', { name: 'Pequeño' }).click()
  await w.waitForTimeout(150)
  const pequeno = await caja()
  await w.getByRole('radio', { name: 'Mediano' }).click()
  await w.waitForTimeout(150)
  const mediano = await caja()
  if (grande.w !== 72 || pequeno.w !== 44 || mediano.w !== 56) fallo(`tamaños ${grande.w} / ${pequeno.w} / ${mediano.w}`)
  if (await w.evaluate(() => localStorage.getItem('dm-doku-tamano')) !== 'mediano') fallo('no guardó el tamaño')
  ok('tamaño en Configuración', { grande: grande.w, pequeno: pequeno.w, mediano: mediano.w })
  await w.locator('input[aria-labelledby="doku-titulo"]').uncheck({ force: true })
  await w.waitForTimeout(200)
  if (await doku().count()) fallo('no se ocultó')
  await foto('06-config')
  await w.locator('input[aria-labelledby="doku-titulo"]').check({ force: true })
  await w.waitForTimeout(200)
  if (!(await doku().count())) fallo('no volvió a aparecer')
  ok('ocultar/mostrar en Configuración')
  await w.keyboard.press('Escape')

  // 10. Tras recargar sigue donde lo dejé
  const antes = await caja()
  await w.reload()
  await doku().waitFor()
  const despues = await caja()
  if (Math.abs(antes.x - despues.x) > 2 || Math.abs(antes.y - despues.y) > 2) fallo(`posición tras recargar ${JSON.stringify(antes)} → ${JSON.stringify(despues)}`)
  ok('posición recordada', despues)
  // 11. Modo AFK: tras 2 minutos sin actividad se duerme; al mover el mouse despierta
  await w.evaluate(() => { const real = Date.now.bind(Date); Date.now = () => real() + 3 * 60 * 1000 })
  await w.waitForTimeout(5600)
  const dormido = (await clases()).includes('doku-dormido')
  const zzz = await w.locator('.doku-zzz').count()
  await doku().screenshot({ path: join(salida, '07-dormido.png') })
  await w.mouse.move(400, 400); await w.mouse.move(420, 410)
  await w.waitForTimeout(100)
  const despierto = !(await clases()).includes('doku-dormido')
  ok('dormido y despierta', { dormido, zzz, despierto })
  if (!dormido || !zzz || !despierto) fallo('modo AFK')
  resultado.ok = true
} catch (e) {
  resultado.errores.push('FALLO ' + e.message)
  await foto('99-fallo').catch(() => {})
} finally {
  resultado.capturas = salida
  console.log(JSON.stringify(resultado, null, 1))
  await navegador.close().catch(() => {})
  proceso.kill()
}
