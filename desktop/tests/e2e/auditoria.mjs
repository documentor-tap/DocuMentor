// Auditoría visual automática (Etapa 3):
//  1. Contraste WCAG AA de todo el texto visible en los 3 temas y en cada herramienta.
//  2. Controles que se enciman o quedan recortados a 100/120/140 % y en densidad cómoda/compacta,
//     en ventana grande (1440×860) y mínima (1100×680).
// Uso: npm run build && node tests/e2e/auditoria.mjs [carpeta-capturas] [texto.txt]
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const perfil = mkdtempSync(join(tmpdir(), 'documentor-auditoria-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const texto = process.argv[3] ? readFileSync(process.argv[3], 'utf8')
  : 'Concurrencia en Java\n\nUn hilo es la unidad mínima de ejecución dentro de un proceso. Los hilos comparten la memoria del proceso y por eso necesitan sincronización. '.repeat(6)
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', DOCUMENTOR_SIN_NUBE: '1' }
const proceso = spawn('node_modules/electron/dist/electron.exe', ['.', '--remote-debugging-port=9336'], { env, stdio: 'ignore' })

let nav
for (let i = 0; i < 40 && !nav; i++) { await new Promise((r) => setTimeout(r, 500)); nav = await chromium.connectOverCDP('http://127.0.0.1:9336').catch(() => null) }
let w
for (let i = 0; i < 40 && !w; i++) { w = nav.contexts()[0]?.pages().find((p) => !p.url().startsWith('devtools')); if (!w) await new Promise((r) => setTimeout(r, 250)) }

const TEMAS = ['crema', 'pizarra', 'terracota']
const HERRAMIENTAS = ['Flashcards', 'Examen', 'Mapa mental', 'Infografía']
const resultado = { contraste: {}, colisiones: {}, errores: [] }
w.on('pageerror', (e) => resultado.errores.push(e.message))

try {
  // ---------------------------------------------------------------- preparar un cuaderno con todo generado
  await w.setViewportSize({ width: 1440, height: 860 })
  await w.waitForSelector('.welcome')
  await w.getByRole('button', { name: 'Pegar texto' }).first().click()
  await w.locator('dialog textarea').fill(texto)
  await w.getByRole('button', { name: 'Usar este texto' }).click()
  await w.waitForSelector('.doc-text')
  await w.waitForFunction(() => document.querySelector('.cap-title b:nth-of-type(2)')?.textContent !== '0')
  for (const [tab, boton, listo] of [['Flashcards', /Generar flashcards/, '.card-wrap'], ['Examen', /Generar examen/, '.examen'],
    ['Mapa mental', /Generar mapa mental/, '.mapa-lienzo svg g'], ['Infografía', /Generar infografía/, '.info-hoja']]) {
    await w.getByRole('tab', { name: tab }).click()
    await w.getByRole('button', { name: boton }).click()
    await w.waitForSelector(listo)
  }
  // Examen a la mitad: una respuesta confirmada para auditar los estados correcta/incorrecta
  await w.getByRole('tab', { name: 'Examen' }).click()
  await w.locator('.opcion').first().click()
  await w.getByRole('button', { name: 'Confirmar respuesta' }).click()
  // Asistente con resumen
  const asis = w.locator('.asistente')
  if (!(await asis.evaluate((e) => e.classList.contains('abierto')))) await asis.locator('.as-titulo').click()
  await w.getByRole('button', { name: /Resumir fuentes/ }).click()
  await w.waitForSelector('.as-resumen')
  // cerrar los avisos con su botón (no tocar el DOM de React)
  for (let i = 0; i < 8 && await w.locator('[data-sonner-toast] [data-close-button]').count(); i++) {
    await w.locator('[data-sonner-toast] [data-close-button]').first().click({ force: true }).catch(() => {})
    await w.waitForTimeout(150)
  }

  const aplicar = (tema, escala = 1, densidad = 'comoda') => w.evaluate(([t, e, d]) => {
    const r = document.documentElement
    r.dataset.tema = t
    r.dataset.theme = t === 'pizarra' ? 'dark' : 'light'
    r.dataset.densidad = d
    r.style.setProperty('--scale', String(e))
  }, [tema, escala, densidad])

  // ---------------------------------------------------------------- 1. contraste
  const medirContraste = () => w.evaluate(() => {
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a } }
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
    const lum = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b)
    const mezclar = (f, b) => ({ r: f.r * f.a + b.r * (1 - f.a), g: f.g * f.a + b.g * (1 - f.a), b: f.b * f.a + b.b * (1 - f.a), a: 1 })
    const fondo = (el) => {
      const capas = []
      for (let e = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor)
        if (c && c.a > 0) { capas.push(c); if (c.a >= 1) break }
      }
      let b = { r: 255, g: 255, b: 255, a: 1 }
      for (const c of capas.reverse()) b = mezclar(c, b)
      return b
    }
    const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
    const fallas = []
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('svg, [aria-hidden="true"], [disabled], .tema-muestra, dialog:not([open])')) continue
      const propio = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
      if (!propio) continue
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2 || cs.visibility === 'hidden' || Number(cs.opacity) < 0.1) continue
      if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue
      const color = parse(cs.color)
      if (!color) continue
      const bg = fondo(el)
      const fg = color.a < 1 ? mezclar(color, bg) : color
      const L1 = lum(fg), L2 = lum(bg)
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      const px = parseFloat(cs.fontSize)
      const grande = px >= 24 || (px >= 18.66 && Number(cs.fontWeight) >= 700)
      const minimo = grande ? 3 : 4.5
      if (ratio < minimo) {
        const t = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').slice(0, 40)
        fallas.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} «${t}» ${ratio.toFixed(2)}:1 (${hex(fg)} sobre ${hex(bg)})`)
      }
    }
    return [...new Set(fallas)]
  })

  for (const tema of TEMAS) {
    await aplicar(tema)
    const fallas = new Set()
    for (const h of HERRAMIENTAS) {
      await w.getByRole('tab', { name: h }).click()
      await w.waitForTimeout(250)
      for (const f of await medirContraste()) fallas.add(`[${h}] ${f}`)
      if (h === 'Flashcards') await w.screenshot({ path: join(salida, `tema-${tema}.png`) })
    }
    await w.getByRole('tab', { name: /Preguntar/ }).click()
    for (const f of await medirContraste()) fallas.add(`[Asistente chat] ${f}`)
    await w.getByRole('tab', { name: /^Resumen/ }).click()
    await w.keyboard.press('Control+,')
    await w.waitForSelector('dialog[open] .temas')
    await w.waitForTimeout(200)
    for (const f of await medirContraste()) fallas.add(`[Configuración] ${f}`)
    await w.screenshot({ path: join(salida, `config-${tema}.png`) })
    await w.keyboard.press('Escape')
    resultado.contraste[tema] = [...fallas]
  }

  // ---------------------------------------------------------------- 2. colisiones y recortes
  const medirColisiones = () => w.evaluate(() => {
    // Rectángulo realmente visible: recortado por cada ancestro que no deja desbordar
    const recorte = (el) => {
      let r = el.getBoundingClientRect()
      let x1 = r.left, y1 = r.top, x2 = r.right, y2 = r.bottom
      let porPanel = false   // recortado por un contenedor SIN scroll (eso sí es un defecto)
      let hayScroll = false  // dentro de una zona que se desplaza, quedar a medias es normal
      for (let p = el.parentElement; p; p = p.parentElement) {
        const cs = getComputedStyle(p)
        if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue
        const pr = p.getBoundingClientRect()
        const antes = (x2 - x1) * (y2 - y1)
        x1 = Math.max(x1, pr.left); y1 = Math.max(y1, pr.top); x2 = Math.min(x2, pr.right); y2 = Math.min(y2, pr.bottom)
        const despues = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
        const desplazable = /auto|scroll/.test(cs.overflowX + cs.overflowY)
        if (!desplazable && despues < antes - 4) porPanel = true
        if (desplazable && (p.scrollHeight > p.clientHeight + 1 || p.scrollWidth > p.clientWidth + 1)) hayScroll = true
      }
      return { x1, y1, x2, y2, porPanel: porPanel && !hayScroll, area: Math.max(0, x2 - x1) * Math.max(0, y2 - y1) }
    }
    const visibles = [...document.querySelectorAll('button, a[href], input, textarea, select, [role="tab"], [role="radio"], .k-row')]
      .filter((e) => !e.closest('dialog:not([open]), [aria-hidden="true"]') && getComputedStyle(e).visibility !== 'hidden')
      .map((e) => ({ e, v: recorte(e) }))
      .filter(({ v }) => v.area > 4)
    const nombre = (e) => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().replace(/\s+/g, ' ').slice(0, 30)
    const problemas = []
    for (let i = 0; i < visibles.length; i++) {
      const { e, v } = visibles[i]
      for (let j = i + 1; j < visibles.length; j++) {
        const b = visibles[j]
        if (e.contains(b.e) || b.e.contains(e)) continue
        const x = Math.min(v.x2, b.v.x2) - Math.max(v.x1, b.v.x1)
        const y = Math.min(v.y2, b.v.y2) - Math.max(v.y1, b.v.y1)
        if (x > 2 && y > 2) problemas.push(`encima: «${nombre(e)}» y «${nombre(b.e)}» (${Math.round(x)}×${Math.round(y)} px)`)
      }
      if (v.porPanel) problemas.push(`cortado por su panel: «${nombre(e)}»`)
      // botones de una sola línea cuyo texto se partió en dos (se ve desordenado)
      if (e.matches('.cmdk, .k-nuevo, .btn, [role="tab"]')) {
        const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3
        const textoAlto = [...e.querySelectorAll('span, kbd')].some((s) => s.getBoundingClientRect().height > lh * 1.7)
        if (textoAlto) problemas.push(`texto partido en dos líneas: «${nombre(e)}»`)
      }
      if ((e.tagName === 'BUTTON' || e.getAttribute('role') === 'tab') && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).textOverflow !== 'ellipsis' && e.clientWidth > 0) {
        problemas.push(`texto que no cabe: «${nombre(e)}» (${e.scrollWidth}px en ${e.clientWidth}px)`)
      }
    }
    return [...new Set(problemas)]
  })

  await aplicar('crema')
  for (const [ancho, alto] of [[1440, 860], [1100, 680]]) {
    await w.setViewportSize({ width: ancho, height: alto })
    for (const escala of [1, 1.2, 1.4]) {
      for (const densidad of ['comoda', 'compacta']) {
        await aplicar('crema', escala, densidad)
        const clave = `${ancho}x${alto} · ${Math.round(escala * 100)}% · ${densidad}`
        const lista = new Set()
        for (const h of HERRAMIENTAS) {
          await w.getByRole('tab', { name: h }).click()
          await w.waitForTimeout(220)
          for (const p of await medirColisiones()) lista.add(`[${h}] ${p}`)
          if (escala === 1.4 && densidad === 'compacta' && (h === 'Mapa mental' || h === 'Examen')) {
            await w.screenshot({ path: join(salida, `escala140-${ancho}-${h.replace(/\W+/g, '')}.png`) })
          }
        }
        resultado.colisiones[clave] = [...lista]
      }
    }
  }
} catch (e) {
  resultado.errores.push(String(e))
} finally {
  console.log(JSON.stringify({ ...resultado, capturas: salida }, null, 1))
  await nav.close().catch(() => {})
  proceso.kill()
}
