// Cuenta en la app real contra un Supabase SIMULADO en 127.0.0.1 (no toca el proyecto real):
// Asistente como módulo movible, ver contraseña, recuperar la cuenta (código y enlace) e inicio de sesión.
// Uso: node tests/e2e/cuenta.mjs <carpeta-capturas>
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const USUARIO = { id: '11111111-2222-4333-8444-555555555555', email: 'demo@ejemplo.mx', user_metadata: { nombre: 'Demo' }, created_at: '2026-12-01T10:00:00Z' }
const HASH = 'pkce_0123456789abcdefghijklmnopqrstuv'
const vistos = []
let contrasena = 'vieja1234'
const servidor = createServer((req, res) => {
  let t = ''
  req.on('data', (c) => (t += c))
  req.on('end', () => {
    const cuerpo = t ? JSON.parse(t) : null
    vistos.push({ metodo: req.method, ruta: req.url.split('?')[0] + (req.url.includes('grant_type') ? '?' + req.url.split('?')[1] : ''), cuerpo })
    const json = (e, d) => { res.writeHead(e, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)) }
    const sesion = (acc) => ({ access_token: acc, refresh_token: 'ref-' + acc, expires_in: 3600, token_type: 'bearer', user: USUARIO })
    const u = req.url
    if (u.split('?')[0] === '/auth/v1/recover') return json(200, {})
    if (u.split('?')[0] === '/auth/v1/signup') return json(200, { ...USUARIO, email: cuerpo.email, identities: [{ id: 'x' }], confirmation_sent_at: 'ahora' })
    if (u.split('?')[0] === '/auth/v1/resend') return json(200, {})
    if (u === '/auth/v1/verify' && cuerpo.type === 'signup') {
      return cuerpo.token === '445566' ? json(200, sesion('acc-ver')) : json(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }
    if (u === '/auth/v1/verify') {
      const okCodigo = cuerpo.type === 'recovery' && cuerpo.email === USUARIO.email && cuerpo.token === '654321'
      const okHash = cuerpo.type === 'recovery' && cuerpo.token_hash === HASH
      return okCodigo || okHash ? json(200, sesion('acc-rec')) : json(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }
    if (u === '/auth/v1/user' && req.method === 'GET') {
      return ['Bearer acc-enlace', 'Bearer acc-ajeno'].includes(req.headers.authorization)
        ? json(200, req.headers.authorization === 'Bearer acc-ajeno' ? { ...USUARIO, email: 'ajeno@ejemplo.mx' } : USUARIO) : json(401, { msg: 'invalid JWT' })
    }
    if (u === '/auth/v1/user' && req.method === 'PUT') { contrasena = cuerpo.password; return json(200, USUARIO) }
    if (u === '/auth/v1/token?grant_type=password') {
      return cuerpo.password === contrasena ? json(200, sesion('acc-login')) : json(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    if (u.startsWith('/auth/v1/logout')) { res.writeHead(204); return res.end() }
    if (u.startsWith('/rest/v1/')) return req.method === 'GET' ? json(200, []) : json(201, [])
    json(404, { msg: 'no existe' })
  })
})
await new Promise((r) => servidor.listen(0, '127.0.0.1', r))
const urlSimulada = `http://127.0.0.1:${servidor.address().port}`

const perfil = mkdtempSync(join(tmpdir(), 'documentor-cuenta-'))
const salida = process.argv[2] ?? join(perfil, 'capturas')
mkdirSync(salida, { recursive: true })
const env = { ...process.env, DOCUMENTOR_PERFIL: perfil, OPENROUTER_API_KEY: '', SUPABASE_URL: '', SUPABASE_ANON_KEY: '', DOCUMENTOR_SIN_NUBE: '1', DOCUMENTOR_SUPABASE_PRUEBA: urlSimulada }
const proceso = spawn('node_modules/electron/dist/electron.exe', ['.', '--remote-debugging-port=9335'], { env, stdio: 'ignore' })
const resultado = { pasos: [], errores: [] }
const ok = (paso, detalle = true) => resultado.pasos.push({ paso, detalle })
const fallo = (m) => { throw new Error(m) }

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

try {
  await w.waitForSelector('.welcome')
  await w.waitForSelector('.tour-tarjeta', { timeout: 6000 }).catch(() => {})
  await w.keyboard.press('Escape')
  await w.waitForSelector('.tour-tarjeta', { state: 'detached', timeout: 4000 }).catch(() => {})

  // 1. Asistente como módulo propio y movible
  await w.keyboard.press('Control+N')
  await w.waitForSelector('[data-modulo="asistente"]', { timeout: 8000 })
  if (await w.locator('[data-modulo="kardex"] .asistente').count()) fallo('El asistente sigue dentro del Kárdex')
  // Orden visual (de izquierda a derecha); la ventana es una cuadrícula y ya no usa la propiedad CSS order
  const ordenDe = () => w.evaluate(() => (() => {
    const ms = ['kardex', 'fuentes', 'estudio', 'asistente']
    const cajas = ms.map((m) => { const e = document.querySelector(`[data-modulo="${m}"]`); const r = e?.getBoundingClientRect(); return r ? [m, Math.round(r.left), Math.round(r.top)] : [m, null, null] })
    const vis = cajas.filter((c) => c[1] !== null).sort((a, b) => a[1] - b[1] || a[2] - b[2])
    return cajas.map(([m]) => { const i = vis.findIndex((c) => c[0] === m); return i < 0 ? null : i })
  })())
  ok('orden-inicial', await ordenDe())
  await foto('c01-asistente-modulo')
  await w.locator('[data-modulo="asistente"] .asa-modulo').first().focus()
  for (let i = 0; i < 3; i++) { await w.keyboard.press('ArrowLeft'); await w.waitForTimeout(120) }
  const movido = await ordenDe()
  if (movido[3] !== 0) fallo(`El asistente no quedó primero: ${movido}`)
  ok('asistente-movido-al-inicio', movido)
  await foto('c02-asistente-a-la-izquierda')
  await w.keyboard.press('Control+J')
  await w.waitForSelector('.asistente.plegado')
  ok('asistente-plegado', true)
  await foto('c03-asistente-plegado')
  await w.keyboard.press('Control+J')
  await w.getByRole('button', { name: 'Restaurar diseño original' }).click()
  await w.waitForTimeout(300)
  ok('orden-restaurado', await ordenDe())

  // 2. Ver contraseña
  await w.locator('.perfil-btn').click()
  await w.waitForSelector('dialog[open] .perfil-form')
  const campo = w.locator('dialog[open] .campo-contrasena input').first()
  await campo.fill('secreta123')
  const antes = await campo.getAttribute('type')
  await w.getByRole('button', { name: 'Mostrar contraseña' }).first().click()
  const despues = await campo.getAttribute('type')
  await foto('c04-ver-contrasena')
  if (antes !== 'password' || despues !== 'text') fallo(`Ver contraseña: ${antes} → ${despues}`)
  await w.getByRole('button', { name: 'Ocultar contraseña' }).first().click()
  ok('ver-contrasena', { antes, despues, otraVez: await campo.getAttribute('type') })

  // 2b. Crear cuenta → verificar con el código del correo
  await w.getByRole('tab', { name: /Crear cuenta/ }).click()
  await w.locator('dialog[open] input[autocomplete="name"]').fill('Demo')
  await w.locator('dialog[open] input[type="email"]').fill('demo@ejemplo.mx')
  await w.locator('dialog[open] .campo-contrasena input').first().fill('vieja1234')
  await w.locator('dialog[open] .perfil-form').getByRole('button', { name: 'Crear cuenta' }).click()
  await w.waitForSelector('dialog[open] .codigo-otp')
  await w.getByRole('button', { name: 'Reenviar correo' }).click()
  await w.waitForTimeout(300)
  if (!vistos.some((v) => v.ruta === '/auth/v1/resend')) fallo('No se reenvió el código')
  await w.locator('dialog[open] .codigo-otp').fill('445 566')
  await foto('c04b-verificar-cuenta')
  await w.getByRole('button', { name: 'Verificar y entrar' }).click()
  await w.waitForSelector('.perfil-btn.con-sesion', { timeout: 10000 })
  ok('cuenta-verificada-con-codigo', vistos.filter((v) => v.ruta === '/auth/v1/verify').pop().cuerpo)
  await w.getByRole('button', { name: /Cerrar sesión/ }).click()
  await w.waitForSelector('dialog[open] .perfil-form', { timeout: 8000 })

  // 3. Recuperar con código
  await w.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click()
  await w.locator('dialog[open] input[type="email"]').fill('demo@ejemplo.mx')
  await foto('c05-recuperar-paso1')
  await w.getByRole('button', { name: 'Enviar correo' }).click()
  await w.waitForSelector('dialog[open] input[autocomplete="one-time-code"]')
  await foto('c05b-recuperar-codigo')
  if (!vistos.some((v) => v.ruta === '/auth/v1/recover' && v.cuerpo?.email === 'demo@ejemplo.mx')) fallo('No se pidió /recover')
  // Código equivocado → error claro, sin cambiar nada
  await w.locator('dialog[open] input[autocomplete="one-time-code"]').fill('111111')
  const nuevas = w.locator('dialog[open] .campo-contrasena input')
  await nuevas.nth(0).fill('nueva1234')
  await nuevas.nth(1).fill('nueva1234')
  await w.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await w.waitForSelector('[data-sonner-toast]', { timeout: 8000 })
  ok('codigo-incorrecto', (await w.locator('[data-sonner-toast]').last().innerText()).replace(/\s+/g, ' '))
  await foto('c06-recuperar-codigo-incorrecto')
  // Contraseñas distintas
  await w.locator('dialog[open] input[autocomplete="one-time-code"]').fill('654321')
  await nuevas.nth(1).fill('otra1234')
  await w.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await w.waitForTimeout(400)
  if (vistos.filter((v) => v.ruta === '/auth/v1/verify' && v.cuerpo.type === 'recovery').length !== 1) fallo('Con contraseñas distintas no debió llamar a /verify')
  await nuevas.nth(1).fill('nueva1234')
  await foto('c07-recuperar-paso2')
  await w.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await w.waitForSelector('.perfil-btn.con-sesion', { timeout: 10000 })
  if (contrasena !== 'nueva1234') fallo('No se guardó la nueva contraseña')
  ok('recuperado-con-codigo', { verify: vistos.filter((v) => v.ruta === '/auth/v1/verify' && v.cuerpo.type === 'recovery').map((v) => v.cuerpo) })
  await foto('c08-sesion-tras-recuperar')

  // 4. Cerrar sesión, recuperar con el ENLACE pegado y entrar con la contraseña nueva
  await w.getByRole('button', { name: /Cerrar sesión/ }).click()
  await w.waitForSelector('dialog[open] .perfil-form', { timeout: 8000 })
  await w.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click()
  await w.locator('dialog[open] input[type="email"]').fill('demo@ejemplo.mx')
  await w.getByRole('button', { name: 'Enviar correo' }).click()
  await w.locator('dialog[open] input[autocomplete="one-time-code"]').fill(`${urlSimulada}/auth/v1/verify?token=${HASH}&type=recovery&redirect_to=http://localhost:3000`)
  await w.locator('dialog[open] .campo-contrasena input').nth(0).fill('final1234')
  await w.locator('dialog[open] .campo-contrasena input').nth(1).fill('final1234')
  await w.getByRole('button', { name: 'Cambiar contraseña' }).click()
  await w.waitForSelector('.perfil-btn.con-sesion', { timeout: 10000 })
  ok('recuperado-con-enlace', vistos.filter((v) => v.ruta === '/auth/v1/verify').pop().cuerpo)
  await w.getByRole('button', { name: /Cerrar sesión/ }).click()
  await w.waitForSelector('dialog[open] .perfil-form', { timeout: 8000 })
  await w.locator('dialog[open] input[type="email"]').fill('demo@ejemplo.mx')
  await w.locator('dialog[open] .campo-contrasena input').first().fill('final1234')
  await w.locator('dialog[open] .perfil-form').getByRole('button', { name: 'Iniciar sesión' }).click()
  await w.waitForSelector('.perfil-btn.con-sesion', { timeout: 10000 })
  ok('login-con-contrasena-nueva', true)

  // 5. Enlace del correo: Windows abre otra instancia con documentor://auth… y la que está abierta lo recibe
  const abrirEnlace = (url) => new Promise((ok) => {
    const p = spawn('node_modules/electron/dist/electron.exe', ['.', url], { env, stdio: 'ignore' })
    p.on('exit', ok)
    setTimeout(ok, 8000)
  })
  await w.getByRole('button', { name: /Cerrar sesión/ }).click()
  await w.waitForSelector('dialog[open] .perfil-form', { timeout: 8000 })
  // 5a. Un enlace que este equipo no pidió (otra cuenta) se rechaza
  await abrirEnlace('documentor://auth#access_token=acc-ajeno&refresh_token=r1&expires_in=3600&token_type=bearer&type=recovery')
  await w.waitForFunction(() => [...document.querySelectorAll('[data-sonner-toast]')].some((t) => /no se pidió/i.test(t.textContent)), null, { timeout: 10000 })
  if (await w.locator('.perfil-btn.con-sesion').count()) fallo('Se aceptó un enlace que no se pidió')
  ok('enlace-ajeno-rechazado', true)
  // 5b. Pedir recuperación y abrir el enlace: la app entra y pide la nueva contraseña
  await w.getByRole('button', { name: '¿Olvidaste tu contraseña?' }).click()
  await w.locator('dialog[open] input[type="email"]').fill('demo@ejemplo.mx')
  await w.getByRole('button', { name: 'Enviar correo' }).click()
  await w.waitForSelector('dialog[open] input[autocomplete="one-time-code"]')
  const pedidos = vistos.filter((v) => v.ruta === '/auth/v1/recover')
  await abrirEnlace('documentor://auth#access_token=acc-enlace&expires_at=1900000000&expires_in=3600&refresh_token=ref-enlace&token_type=bearer&type=recovery')
  await w.waitForSelector('.nueva-contrasena', { timeout: 10000 })
  await foto('c09-enlace-nueva-contrasena')
  await w.locator('.nueva-contrasena .campo-contrasena input').nth(0).fill('desdeEnlace1')
  await w.locator('.nueva-contrasena .campo-contrasena input').nth(1).fill('desdeEnlace1')
  await w.getByRole('button', { name: 'Guardar contraseña' }).click()
  await w.waitForSelector('.nueva-contrasena', { state: 'detached', timeout: 10000 })
  if (contrasena !== 'desdeEnlace1') fallo('No se guardó la contraseña desde el enlace')
  ok('enlace-recuperacion', { pedidos: pedidos.length, sesion: await w.locator('.perfil-btn.con-sesion').count() })
  await foto('c10-enlace-listo')
  // 5c. El mismo enlace otra vez (ya no está pendiente) se rechaza
  await abrirEnlace('documentor://auth#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  await w.waitForFunction(() => [...document.querySelectorAll('[data-sonner-toast]')].some((t) => /ya se usó o venció/i.test(t.textContent)), null, { timeout: 10000 })
  ok('enlace-vencido', true)
  // 6. Foto de perfil (v2.3): opcional, se pone desde el Perfil y se ve también en la barra de título
  if (!(await w.locator('dialog[open] .perfil-cuenta').count())) await w.locator('.perfil-btn').click()
  await w.waitForSelector('dialog[open] .perfil-foto')
  if (await w.locator('.perfil-btn img.con-foto').count()) fallo('La cuenta nueva no debía tener foto')
  await w.locator('dialog[open] .perfil-foto input[type="file"]').setInputFiles('resources/icon.png')
  await w.waitForSelector('dialog[open] .perfil-foto img.con-foto', { timeout: 10000 })
  await w.waitForSelector('.perfil-btn img.con-foto')
  const subida = vistos.filter((v) => v.metodo === 'PATCH' && v.ruta === '/rest/v1/perfiles').pop()
  if (!subida || !/^data:image\/jpeg;base64,/.test(subida.cuerpo?.avatar_url ?? '')) fallo('No se subió la foto a public.perfiles')
  ok('foto-puesta', { bytes: subida.cuerpo.avatar_url.length })
  await w.locator('dialog[open] .perfil-cab').screenshot({ path: join(salida, 'c11-foto-perfil.png') })
  await w.locator('dialog[open] .perfil-foto').hover()
  await w.getByRole('button', { name: 'Quitar foto de perfil' }).click()
  await w.waitForSelector('dialog[open] .perfil-foto span.avatar', { timeout: 10000 })
  const quitada = vistos.filter((v) => v.metodo === 'PATCH' && v.ruta === '/rest/v1/perfiles').pop()
  if (quitada.cuerpo?.avatar_url !== null) fallo('No se quitó la foto en public.perfiles')
  ok('foto-quitada', true)
  resultado.ok = true
} catch (e) {
  resultado.ok = false
  resultado.fallo = e.message
  await foto('zz-fallo').catch(() => {})
} finally {
  resultado.capturas = salida
  resultado.peticionesAuth = vistos.filter((v) => v.ruta.startsWith('/auth')).map((v) => `${v.metodo} ${v.ruta}`)
  console.log(JSON.stringify(resultado, null, 1))
  await navegador?.close().catch(() => {})
  proceso.kill()
  servidor.close()
}
