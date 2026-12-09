// Recorrido de la v2.1 en la app real (perfil temporal, sin nube, sin API key):
// tutorial de primer uso, Estado del Sistema, Perfil, Agregar fuentes (validación, contexto y texto),
// layout reordenable (arrastre, teclado y restaurar), Configuración > Almacenamiento e IA.
// Uso: node tests/e2e/v21.mjs <carpeta-capturas>
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { copyFileSync, existsSync, mkdtempSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-v21-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const exe = process.env.DM_EXE ?? 'node_modules/electron/dist/electron.exe'
const proceso = spawn(exe, [...(process.env.DM_EXE ? [] : ['.']), '--remote-debugging-port=9334'], { env, stdio: 'ignore' })
const resultado = { pasos: [], errores: [] }
const ok = (paso, detalle = true) => { resultado.pasos.push({ paso, detalle }); }
const fallo = (msg) => { throw new Error(msg) }

let navegador
for (let i = 0; i < 40 && !navegador; i++) {
  await new Promise((r) => setTimeout(r, 500))
  navegador = await chromium.connectOverCDP('http://127.0.0.1:9334').catch(() => null)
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

// Archivos de prueba en el perfil temporal
const archivos = join(perfil, 'archivos')
mkdirSync(archivos)
writeFileSync(join(archivos, 'apuntes.md'), '# Requisitos\n\nUn requisito funcional describe un servicio que el sistema debe ofrecer. ' +
  'Un requisito no funcional describe una restricción de calidad como el rendimiento o la seguridad. La validación revisa que los requisitos sean correctos.\n')
writeFileSync(join(archivos, 'tarea.docx'), 'no soportado')
const pdfOrigen = ['../../contexto/rubrica', '../../../contexto/rubrica'].map((d) => join(process.cwd(), d)).find((d) => existsSync(d))
let pdf = null
if (pdfOrigen) {
  const n = readdirSync(pdfOrigen).find((f) => f.endsWith('.pdf'))
  if (n) { pdf = join(archivos, 'contexto.pdf'); copyFileSync(join(pdfOrigen, n), pdf) }
}

try {
  // 1. Tutorial de primer uso
  await w.waitForSelector('.welcome')
  await w.waitForSelector('.tour-tarjeta', { timeout: 6000 })
  await foto('01-tutorial-paso1')
  const titulos = []
  for (let i = 0; i < 20 && await w.locator('.tour-tarjeta').count(); i++) {
    titulos.push(await w.locator('#tour-titulo').innerText())
    if (i === 2) await foto('02-tutorial-agregar-fuentes')
    await w.locator('.tour-tarjeta .btn.primary').click()
    await w.waitForTimeout(120)
  }
  if (await w.locator('.tour').count()) fallo('El tutorial no se cerró al terminar')
  // v2.3: el recorrido explica el flujo completo y termina con la ayuda, los atajos y Doku
  for (const t of ['Bienvenido a DocuMentor', 'Fuentes: lee tu documento', 'Estudio: genera y practica', 'Buscador y atajos', 'Configuración', 'Doku, tu compañero']) {
    if (!titulos.includes(t)) fallo(`Falta el paso «${t}» del tutorial: ${titulos.join(' | ')}`)
  }
  ok('tutorial', titulos)

  // 2. Estado del sistema (sin barra inferior)
  if (await w.locator('footer.status').count()) fallo('La barra de estado inferior sigue presente')
  await w.locator('.pildora-estado').click()
  await w.waitForSelector('.bento')
  const tarjetas = await w.locator('.bento-card h3').allInnerTexts()
  await foto('03-estado-sistema')
  if (tarjetas.length !== 4) fallo(`Bento con ${tarjetas.length} tarjetas`)
  ok('estado', { tarjetas, almacen: await w.locator('.bc-disco .bento-grande').innerText() })
  await w.keyboard.press('Escape')

  // 3. Perfil sin nube
  await w.locator('.perfil-btn').click()
  await w.waitForSelector('dialog[open] .ajuste')
  ok('perfil-sin-nube', await w.locator('dialog[open] .ajuste-nota').first().innerText())
  await w.keyboard.press('Escape')

  // 4. Agregar fuentes: validación real en el proceso principal
  await w.locator('.tb-agregar').click()
  await w.waitForSelector('.af-destino')
  await foto('04-agregar-fuentes')
  const revision = await w.evaluate(async (rutas) => window.documentor.documentos.validar(rutas, 'principal', []),
    [join(archivos, 'tarea.docx'), join(archivos, 'apuntes.md')])
  if (!revision.ok || revision.valor[0].ok || !revision.valor[1].ok) fallo(`Validación inesperada: ${JSON.stringify(revision)}`)
  ok('validacion', revision.valor.map((r) => `${r.nombre}: ${r.ok ? 'ok' : r.motivo}`))
  // Soltar archivos «sintéticos» (sin ruta real) debe avisar, no fallar
  await w.evaluate(() => {
    const dt = new DataTransfer()
    dt.items.add(new File(['hola'], 'falso.txt', { type: 'text/plain' }))
    const zona = document.querySelector('.af-drop')
    zona.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }))
  })
  await w.waitForTimeout(300)
  // Pegar texto como fuente principal
  await w.getByRole('tab', { name: 'Pegar texto' }).click()
  await w.locator('dialog[open] textarea').fill('El ciclo de vida del software incluye análisis, diseño, implementación, pruebas y mantenimiento. ' +
    'Cada fase produce artefactos que se revisan antes de continuar con la siguiente etapa del proyecto.')
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')
  ok('texto-pegado', await w.locator('.doc-chip .name').innerText())
  // Fuente .md por el mismo camino que el arrastre (leerArrastrado) y PDF de contexto
  const md = await w.evaluate(async (r) => window.documentor.documentos.leerArrastrado(r), join(archivos, 'apuntes.md'))
  if (!md.ok || !md.valor.texto.includes('requisito funcional')) fallo('No se leyó el .md')
  ok('lee-md', md.valor.nombre)
  if (pdf) {
    const ctx = await w.evaluate(async (r) => window.documentor.documentos.contextoDesdeRuta(r), pdf)
    if (!ctx.ok) fallo(`PDF de contexto: ${ctx.error}`)
    ok('contexto-pdf', `${ctx.valor.nombre} · ${ctx.valor.palabrasLegibles ?? 'solo en línea'} palabras`)
  }
  // Al cerrar el tutorial no vuelve a abrirse
  if (await w.evaluate(() => window.documentor.app.tutorialVisto()) !== true) fallo('tutorialVisto no quedó guardado')

  // 5. Layout: arrastrar Estudio antes del Kárdex
  // Orden visual: de izquierda a derecha y, en una misma columna, de arriba abajo
  const ordenDe = () => w.evaluate(() => { const r = (() => {
    const ms = ['kardex', 'fuentes', 'estudio', 'asistente']
    const cajas = ms.map((m) => { const e = document.querySelector(`[data-modulo="${m}"]`); const r = e?.getBoundingClientRect(); return r ? [m, Math.round(r.left), Math.round(r.top)] : [m, null, null] })
    const vis = cajas.filter((c) => c[1] !== null).sort((a, b) => a[1] - b[1] || a[2] - b[2])
    return cajas.map(([m]) => { const i = vis.findIndex((c) => c[0] === m); return i < 0 ? null : i })
  })(); return ['kardex', 'fuentes', 'estudio', 'asistente'].map((m, i) => [m, r[i]]) })
  ok('layout-inicial', await ordenDe())
  await w.evaluate(() => {
    const dt = new DataTransfer()
    const asa = document.querySelector('[data-modulo="estudio"] .asa-modulo')
    const destino = document.querySelector('[data-modulo="kardex"]')
    const r = destino.getBoundingClientRect()
    asa.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }))
    destino.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 50 }))
  })
  await w.waitForTimeout(100)
  await foto('05-layout-arrastrando')
  await w.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('application/x-documentor-modulo', 'estudio')
    const destino = document.querySelector('[data-modulo="kardex"]')
    const r = destino.getBoundingClientRect()
    destino.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 50 }))
    destino.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 50 }))
    document.querySelector('[data-modulo="estudio"] .asa-modulo').dispatchEvent(new DragEvent('dragend', { bubbles: true }))
  })
  await w.waitForTimeout(300)
  const tras = await ordenDe()
  if (tras.find(([m]) => m === 'estudio')[1] !== 0) fallo(`Estudio no quedó primero: ${JSON.stringify(tras)}`)
  await foto('06-layout-estudio-primero')
  ok('layout-arrastre', tras)
  // Teclado: asa de Fuentes + flecha izquierda
  await w.locator('[data-modulo="fuentes"] .asa-modulo').focus()
  await w.keyboard.press('ArrowLeft')
  await w.waitForTimeout(200)
  ok('layout-teclado', await ordenDe())
  // v2.3: apilar Fuentes debajo del Kárdex, con la zona marcada y la vista previa mientras se arrastra
  await w.getByRole('button', { name: 'Restaurar diseño original' }).click()
  await w.waitForTimeout(300)
  const previa = await w.evaluate(() => {
    const dt = new DataTransfer()
    const destino = document.querySelector('[data-modulo="kardex"]')
    const r = destino.getBoundingClientRect()
    document.querySelector('[data-modulo="fuentes"] .asa-modulo').dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true }))
    destino.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.bottom - 20 }))
    return null
  })
  await w.waitForTimeout(150)
  const zona = await w.locator('[data-modulo="kardex"]').getAttribute('data-destino')
  const etiqueta = await w.locator('[data-modulo="kardex"]').getAttribute('data-etiqueta')
  const celdas = await w.locator('.vista-previa .vp-celda').allInnerTexts()
  await foto('06b-apilar-vista-previa')
  if (zona !== 'abajo' || !celdas.length) fallo(`Sin zona o vista previa: ${zona} ${celdas}`)
  ok('apilar-vista-previa', { zona, etiqueta, celdas, previa })
  await w.evaluate(() => {
    const dt = new DataTransfer()
    dt.setData('application/x-documentor-modulo', 'fuentes')
    const destino = document.querySelector('[data-modulo="kardex"]')
    const r = destino.getBoundingClientRect()
    destino.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.bottom - 20 }))
    document.querySelector('[data-modulo="fuentes"] .asa-modulo').dispatchEvent(new DragEvent('dragend', { bubbles: true }))
  })
  await w.waitForTimeout(400)
  const k = await w.locator('[data-modulo="kardex"]').boundingBox()
  const f = await w.locator('[data-modulo="fuentes"]').boundingBox()
  if (Math.abs(k.x - f.x) > 2 || f.y < k.y + k.height - 2) fallo(`Fuentes no quedó debajo del Kárdex: ${JSON.stringify({ k, f })}`)
  if (await w.locator('.vista-previa').count()) fallo('La vista previa no se cerró al soltar')
  await foto('06c-apilado')
  ok('apilado', { kardex: k, fuentes: f, guardado: (await w.evaluate(() => window.documentor.preferencias.obtener())).layoutModulos })
  // Teclado: ↑ en Fuentes (apilado) la sube arriba del Kárdex; ← la saca a su propia columna
  await w.locator('[data-modulo="fuentes"] .asa-modulo').focus()
  await w.keyboard.press('ArrowUp')
  await w.waitForTimeout(250)
  const arriba = (await w.evaluate(() => window.documentor.preferencias.obtener())).layoutModulos
  if (JSON.stringify(arriba[0]) !== JSON.stringify(['fuentes', 'kardex', 'asistente'])) fallo(`↑ no la subió: ${JSON.stringify(arriba)}`)
  await w.keyboard.press('ArrowLeft')
  await w.waitForTimeout(250)
  const fuera = (await w.evaluate(() => window.documentor.preferencias.obtener())).layoutModulos
  if (JSON.stringify(fuera[0]) !== JSON.stringify(['fuentes'])) fallo(`← no la sacó de la pila: ${JSON.stringify(fuera)}`)
  ok('apilar-teclado', { arriba, fuera })
  // v2.3: divisores. Restaurar, ensanchar Fuentes arrastrando, mover la división Kárdex / Asistente con el teclado
  await w.getByRole('button', { name: 'Restaurar diseño original' }).click()
  await w.waitForTimeout(400)
  const base = await w.evaluate(() => window.documentor.preferencias.obtener().then((p) => p.layoutModulos ?? null))
  // Ocultar y volver a mostrar Fuentes vuelve a crear el panel: el divisor debe seguir al panel nuevo (antes se quedaba fijo)
  await w.keyboard.press('Control+Shift+F'); await w.waitForTimeout(250)
  await w.keyboard.press('Control+Shift+F'); await w.waitForTimeout(400)
  const div = w.locator('[data-divisor="ancho"][data-columna="fuentes"]')
  const caja0 = await w.locator('[data-modulo="fuentes"]').boundingBox()
  const d0 = await div.boundingBox()
  await w.mouse.move(d0.x + d0.width / 2, d0.y + d0.height / 2)
  await w.mouse.down()
  await w.mouse.move(d0.x + d0.width / 2 - 120, d0.y + d0.height / 2, { steps: 8 })
  await foto('06d-divisor-arrastrando')
  await w.waitForTimeout(120)
  const dMedio = await div.boundingBox()
  if (Math.abs(dMedio.x - (d0.x - 120)) > 6) fallo(`La línea del divisor no siguió al mouse: ${d0.x} → ${dMedio.x} (esperado ${d0.x - 120})`)
  await w.mouse.up()
  await w.waitForTimeout(350)
  const caja1 = await w.locator('[data-modulo="fuentes"]').boundingBox()
  if (await div.evaluate((e) => e === document.activeElement)) fallo('El divisor se quedó marcado (con foco) al soltarlo')
  if (Math.abs(caja1.width - caja0.width - 120) > 4) fallo(`El divisor no ensanchó Fuentes: ${caja0.width} → ${caja1.width}`)
  // Tope: arrastrar muchísimo no deja a Estudio con menos de su mínimo
  const d1 = await div.boundingBox()
  await w.mouse.move(d1.x + 6, d1.y + 200); await w.mouse.down(); await w.mouse.move(d1.x - 2000, d1.y + 200, { steps: 6 }); await w.mouse.up()
  await w.waitForTimeout(350)
  const estudioMin = (await w.locator('[data-modulo="estudio"]').boundingBox()).width
  if (estudioMin < 330) fallo(`Estudio quedó demasiado angosto: ${estudioMin}`)
  const sep = w.locator('[data-divisor="alto"][data-columna="kardex+asistente"]')
  const k0 = (await w.locator('[data-modulo="kardex"]').boundingBox()).height
  await sep.focus()
  for (let i = 0; i < 5; i++) await w.keyboard.press('ArrowDown')
  await w.waitForTimeout(300)
  const k1 = (await w.locator('[data-modulo="kardex"]').boundingBox()).height
  if (k1 - k0 < 60) fallo(`La división no bajó: ${k0} → ${k1}`)
  // Tope de altura: muchas veces hacia abajo deja al Asistente con al menos 160 px
  for (let i = 0; i < 60; i++) await w.keyboard.press('ArrowDown')
  await w.waitForTimeout(300)
  const asisMin = (await w.locator('[data-modulo="asistente"]').boundingBox()).height
  if (asisMin < 158) fallo(`El Asistente quedó demasiado bajo: ${asisMin}`)
  await foto('06e-divisores')
  const tamanos = await w.evaluate(() => JSON.parse(localStorage.getItem('dm-tamanos-paneles')))
  ok('divisores', { base, fuentes: [caja0.width, caja1.width], estudioMin, kardex: [k0, k1], asisMin, tamanos })
  // Letra por panel: A+ en Fuentes solo cambia Fuentes
  const tamLetra = (sel) => w.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
  const e0 = await tamLetra('.estudio .col-head .studio-titulo, .estudio .col-head h2'), f0 = await tamLetra('.fuentes .col-head h2')
  await w.getByRole('button', { name: 'Aumentar la letra de Fuentes' }).click()
  await w.getByRole('button', { name: 'Aumentar la letra de Fuentes' }).click()
  await w.waitForTimeout(150)
  const e1 = await tamLetra('.estudio .col-head .studio-titulo, .estudio .col-head h2'), f1 = await tamLetra('.fuentes .col-head h2')
  if (!(f1 > f0) || e1 !== e0) fallo(`Letra por panel: Fuentes ${f0}→${f1}, Estudio ${e0}→${e1}`)
  // Ctrl + cambia todo; Ctrl 0 regresa
  await w.locator('body').click({ position: { x: 5, y: 5 } }).catch(() => {})
  await w.keyboard.press('Control+Equal')
  await w.waitForTimeout(200)
  const general = (await w.evaluate(() => window.documentor.preferencias.obtener())).escalaFuente
  await w.keyboard.press('Control+0')
  await w.waitForTimeout(200)
  const generalNormal = (await w.evaluate(() => window.documentor.preferencias.obtener())).escalaFuente
  if (general !== 1.05 || generalNormal !== 1) fallo(`Ctrl + / Ctrl 0: ${general} → ${generalNormal}`)
  // Restaurar diseño original devuelve tamaños y letra de los paneles
  await w.getByRole('button', { name: 'Restaurar diseño original' }).click()
  await w.waitForTimeout(400)
  const trasRestaurar = await w.evaluate(() => ({ t: localStorage.getItem('dm-tamanos-paneles'), f: localStorage.getItem('dm-escala-fuentes') }))
  const f2 = await tamLetra('.fuentes .col-head h2')
  if (f2 !== f0 || !trasRestaurar.t.includes('"anchos":{}')) fallo(`Restaurar no regresó tamaños: ${JSON.stringify(trasRestaurar)} ${f0}/${f2}`)
  ok('letra-por-panel', { fuentes: [f0, f1, f2], estudio: [e0, e1], general, generalNormal })
  await foto('06f-restaurado')
  // Persistencia: el orden quedó en las preferencias
  ok('layout-guardado', (await w.evaluate(() => window.documentor.preferencias.obtener())).layoutModulos)
  // El botón solo aparece si algo cambió; aquí ya está todo como el original
  const botonRestaurar = w.getByRole('button', { name: 'Restaurar diseño original' })
  if (await botonRestaurar.count()) await botonRestaurar.click()
  await w.waitForTimeout(300)
  const restaurado = await ordenDe()
  // Diseño base v2.3: Kárdex (0) con el Asistente debajo (1), Estudio (2) y Fuentes (3)
  if (restaurado.map(([, o]) => o).join() !== '0,3,2,1') fallo(`No se restauró: ${JSON.stringify(restaurado)}`)
  ok('layout-restaurado', restaurado)

  // 6. Configuración > Almacenamiento: cambio de carpeta (migrar) dentro del perfil temporal
  await w.keyboard.press('Control+,')
  await w.waitForSelector('dialog[open] .ajuste')
  await w.getByRole('tab', { name: 'Almacenamiento' }).click()
  await w.getByRole('heading', { name: 'Almacenamiento' }).scrollIntoViewIfNeeded()
  await foto('07-config-almacenamiento')
  const nueva = join(perfil, 'otra-carpeta')
  const cambio = await w.evaluate(async (r) => window.documentor.almacen.cambiarCarpeta(r, 'migrar'), nueva)
  if (!cambio.ok || cambio.valor.copiados < 1 || cambio.valor.info.carpeta !== nueva) fallo(`Cambio de carpeta: ${JSON.stringify(cambio)}`)
  ok('carpeta-migrada', { copiados: cambio.valor.copiados, cuadernos: cambio.valor.info.cuadernos, predeterminada: cambio.valor.info.predeterminada })
  const regreso = await w.evaluate(async () => window.documentor.almacen.cambiarCarpeta(null, 'limpio'))
  if (!regreso.ok || !regreso.valor.info.predeterminada) fallo('No volvió a la carpeta original')
  ok('carpeta-original', regreso.valor.info.cuadernos)

  // 7. Configuración > IA: modo fijo con el catálogo gratuito
  await w.getByRole('tab', { name: 'Inteligencia artificial' }).click()
  await w.getByRole('radio', { name: 'Modelo fijo' }).click()
  await w.waitForFunction(() => (document.querySelector('dialog[open] select.entrada')?.options.length ?? 0) > 1, null, { timeout: 25000 }).catch(() => {})
  const opciones = await w.locator('dialog[open] select.entrada option').allInnerTexts()
  await w.getByRole('heading', { name: 'Modelo de IA' }).scrollIntoViewIfNeeded()
  await foto('08-config-ia')
  const catalogo = await w.evaluate(() => window.documentor.ia.catalogo())
  if (catalogo.modelos.some((m) => !m.id.endsWith(':free'))) fallo('El catálogo incluyó un modelo de pago')
  ok('catalogo', { modelos: catalogo.modelos.length, origen: catalogo.origen, aviso: catalogo.aviso, opcionesEnLista: opciones.length - 1 })
  if (catalogo.modelos.length) {
    await w.locator('dialog[open] select.entrada').selectOption(catalogo.modelos[0].id)
    await w.waitForTimeout(300)
    ok('modelo-fijo', (await w.evaluate(() => window.documentor.preferencias.obtener())).modeloPreferido)
    await w.getByRole('radio', { name: 'Automático (recomendado)' }).click()
    await w.waitForTimeout(300)
    ok('modo-auto', (await w.evaluate(() => window.documentor.preferencias.obtener())).modeloPreferido)
  }
  await w.keyboard.press('Escape')

  // 8. Paleta: comandos nuevos
  await w.keyboard.press('Control+k')
  await w.locator('.palette input').fill('tutorial')
  ok('paleta', await w.locator('.palette li[role="option"]').allInnerTexts())
  await w.keyboard.press('Enter')
  await w.waitForSelector('.tour-tarjeta')
  await w.waitForTimeout(250)
  await foto('09-tutorial-desde-paleta')
  await w.keyboard.press('Escape')

  // v2.3: Ctrl / abre Configuración → Atajos de teclado, con todos los comandos por sección y un buscador
  await w.keyboard.press('Control+/')
  await w.waitForSelector('.atajos-lista')
  const gruposAtajos = await w.locator('.atajos-grupo h3').allInnerTexts()
  if (gruposAtajos.length < 10) fallo(`Pocas secciones de atajos: ${gruposAtajos.length}`)
  const totalAtajos = await w.locator('.atajo').count()
  await foto('09b-atajos')
  await w.getByLabel('Buscar un atajo').fill('examen')
  const filtrados = await w.locator('.atajo').count()
  if (!filtrados || filtrados >= totalAtajos) fallo(`El buscador de atajos no filtró: ${filtrados} de ${totalAtajos}`)
  await w.getByRole('button', { name: 'Cerrar' }).first().click().catch(() => w.keyboard.press('Escape'))
  await w.waitForSelector('.atajos-lista', { state: 'detached', timeout: 3000 }).catch(async () => { await w.keyboard.press('Escape'); await w.keyboard.press('Escape') })
  ok('atajos', { secciones: gruposAtajos.length, atajos: totalAtajos, filtrados })

  // 9. Modo oscuro de los modales nuevos
  // (la app bloquea las navegaciones, así que no se recarga: se usa el botón de modo oscuro)
  await w.getByRole('button', { name: 'Cambiar a modo oscuro' }).click()
  await w.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  await w.locator('.pildora-estado').click()
  await w.waitForSelector('.bento')
  await foto('10-estado-oscuro')
  await w.keyboard.press('Escape')
  await w.locator('.tb-agregar').click()
  await w.waitForSelector('.af-destino')
  await w.getByRole('radio', { name: /PDF de contexto/ }).click()
  await foto('11-agregar-contexto-oscuro')
  await w.keyboard.press('Escape')

  // 10. Con un cuaderno nuevo (los paneles se vuelven a crear) la línea del divisor sigue al mouse mientras se arrastra
  await w.keyboard.press('Control+n')
  await w.waitForTimeout(600)
  if (!(await w.locator('[data-modulo="fuentes"]').count())) { await w.keyboard.press('Control+Shift+F'); await w.waitForTimeout(400) }
  const divN = w.locator('[data-divisor="ancho"][data-columna="fuentes"]')
  const n0 = await divN.boundingBox()
  await w.mouse.move(n0.x + n0.width / 2, n0.y + n0.height / 2)
  await w.mouse.down()
  await w.mouse.move(n0.x + n0.width / 2 - 80, n0.y + n0.height / 2, { steps: 6 })
  await w.waitForTimeout(120)
  const nMedio = await divN.boundingBox()
  await w.mouse.up()
  if (Math.abs(nMedio.x - (n0.x - 80)) > 6) fallo(`Cuaderno nuevo: la línea del divisor no siguió al mouse (${n0.x} → ${nMedio.x})`)
  // Y al cambiar el tamaño de la ventana, la línea queda pegada al borde de Fuentes (antes se quedaba en el lugar viejo)
  const vista = w.viewportSize() ?? await w.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  await w.setViewportSize({ width: vista.width - 260, height: vista.height })
  await w.waitForTimeout(500)
  const nTras = await divN.boundingBox(), fTras = await w.locator('[data-modulo="fuentes"]').boundingBox()
  await w.setViewportSize(vista)
  if (Math.abs(nTras.x + nTras.width / 2 - fTras.x) > 10) fallo(`Tras cambiar el tamaño de la ventana la línea del divisor quedó en ${nTras.x} y Fuentes empieza en ${fTras.x}`)
  ok('divisor-cuaderno-nuevo', { antes: Math.round(n0.x), durante: Math.round(nMedio.x), ventana: [Math.round(nTras.x), Math.round(fTras.x)] })
  resultado.ok = true
} catch (e) {
  resultado.ok = false
  resultado.fallo = e.message
  await foto('zz-fallo').catch(() => {})
} finally {
  resultado.capturas = salida
  console.log(JSON.stringify(resultado, null, 1))
  await navegador?.close().catch(() => {})
  proceso.kill()
}
