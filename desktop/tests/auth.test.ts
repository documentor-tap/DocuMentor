/**
 * Cuentas (Supabase Auth) contra un servidor HTTP local que imita /auth/v1 de GoTrue.
 * No toca el proyecto real de Supabase ni crea cuentas reales.
 */
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ app: { getPath: () => '.', getAppPath: () => '.', isReady: () => false }, safeStorage: { isEncryptionAvailable: () => false }, net: {} }))

const USUARIO = { id: '11111111-2222-4333-8444-555555555555', email: 'ana@ejemplo.mx', user_metadata: { nombre: 'Ana' }, created_at: '2026-12-01T10:00:00Z' }
let servidor: Server
let url = ''
const vistos: { ruta: string; cuerpo: any; auth: string | undefined; apikey: string | undefined }[] = []

function leer(req: IncomingMessage): Promise<any> {
  return new Promise((ok) => {
    let t = ''
    req.on('data', (c) => (t += c))
    req.on('end', () => ok(t ? JSON.parse(t) : null))
  })
}

beforeAll(async () => {
  servidor = createServer(async (req, res) => {
    const cuerpo = await leer(req)
    vistos.push({ ruta: req.url ?? '', cuerpo, auth: req.headers.authorization, apikey: req.headers.apikey as string | undefined })
    const json = (estado: number, d: unknown) => { res.writeHead(estado, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)) }
    const sesion = { access_token: 'acc-1', refresh_token: 'ref-1', expires_in: 3600, token_type: 'bearer', user: USUARIO }
    if (req.url === '/auth/v1/signup') {
      if (cuerpo.email === 'confirmar@ejemplo.mx') return json(200, { ...USUARIO, email: cuerpo.email, identities: [{ id: 'x' }], confirmation_sent_at: 'ahora' })
      if (cuerpo.email === 'existe@ejemplo.mx') return json(200, { ...USUARIO, email: cuerpo.email, identities: [] })
      if (cuerpo.email === 'limite@ejemplo.mx') return json(429, { code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' })
      return json(200, sesion)
    }
    if (req.url === '/auth/v1/token?grant_type=password') {
      if (cuerpo.password !== 'clave1234') return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
      if (cuerpo.email === 'sinconfirmar@ejemplo.mx') return json(400, { code: 400, error_code: 'email_not_confirmed', msg: 'Email not confirmed' })
      return json(200, sesion)
    }
    if (req.url === '/auth/v1/token?grant_type=refresh_token') {
      if (cuerpo.refresh_token !== 'ref-1') return json(400, { error: 'invalid_grant', error_description: 'Invalid Refresh Token: Refresh Token Not Found' })
      return json(200, { ...sesion, access_token: 'acc-2', refresh_token: 'ref-2' })
    }
    if (req.url === '/auth/v1/logout?scope=local') { res.writeHead(204); return res.end() }
    if (req.url === '/auth/v1/recover') return json(200, {})
    if (req.url === '/auth/v1/resend') return json(200, {})
    if (req.url === '/auth/v1/recover?redirect_to=documentor%3A%2F%2Fauth') return json(200, {})
    if (req.url === '/auth/v1/user' && req.method === 'GET') {
      return req.headers.authorization === 'Bearer acc-enlace' ? json(200, USUARIO) : json(401, { msg: 'invalid JWT' })
    }
    if (req.url === '/auth/v1/verify' && cuerpo.type === 'signup') {
      return cuerpo.token === '112233' && cuerpo.email === 'confirmar@ejemplo.mx'
        ? json(200, { ...sesion, access_token: 'acc-ver' })
        : json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
    }
    if (req.url === '/auth/v1/verify') {
      const valido = cuerpo.type === 'recovery' && ((cuerpo.token === '123456' && cuerpo.email === 'ana@ejemplo.mx') || cuerpo.token_hash === 'pkce_abcdefghijklmnopqrstuvwxyz0123')
      if (!valido) return json(403, { code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
      return json(200, { ...sesion, access_token: 'acc-rec' })
    }
    if (req.url === '/auth/v1/user' && req.method === 'PUT') {
      if (req.headers.authorization !== 'Bearer acc-rec') return json(401, { msg: 'invalid JWT' })
      if (cuerpo.password === 'clave1234') return json(422, { code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' })
      return json(200, USUARIO)
    }
    json(404, { msg: 'no existe' })
  })
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok))
  url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})

afterAll(() => new Promise<void>((ok) => servidor.close(() => ok())))

const cx = () => ({ url, claveAnonima: 'anon-de-prueba' })

describe('Supabase Auth (cliente /auth/v1)', () => {
  it('inicia sesión, manda apikey y convierte la respuesta en tokens con usuario', async () => {
    const { iniciarSesion } = await import('../src/main/nube/auth')
    const t = await iniciarSesion(cx(), ' ana@ejemplo.mx ', 'clave1234')
    expect(t.accessToken).toBe('acc-1')
    expect(t.refreshToken).toBe('ref-1')
    expect(t.usuario).toMatchObject({ id: USUARIO.id, correo: 'ana@ejemplo.mx', nombre: 'Ana' })
    expect(t.expiraEn).toBeGreaterThan(Date.now() + 3500_000)
    const ultima = vistos[vistos.length - 1]
    expect(ultima.apikey).toBe('anon-de-prueba')
    expect(ultima.cuerpo).toEqual({ email: 'ana@ejemplo.mx', password: 'clave1234' })
  })

  it('traduce los errores de GoTrue a mensajes en español', async () => {
    const { iniciarSesion, registrar } = await import('../src/main/nube/auth')
    await expect(iniciarSesion(cx(), 'ana@ejemplo.mx', 'otraclave9')).rejects.toMatchObject({ codigo: 'credenciales' })
    await expect(iniciarSesion(cx(), 'sinconfirmar@ejemplo.mx', 'clave1234')).rejects.toMatchObject({ codigo: 'sin_confirmar' })
    await expect(registrar(cx(), 'Ana', 'limite@ejemplo.mx', 'clave1234')).rejects.toMatchObject({ codigo: 'limite' })
    await expect(registrar(cx(), 'Ana', 'existe@ejemplo.mx', 'clave1234')).rejects.toMatchObject({ codigo: 'existe' })
  })

  it('registro: con confirmación de correo devuelve null; sin ella, la sesión', async () => {
    const { registrar } = await import('../src/main/nube/auth')
    expect(await registrar(cx(), 'Ana', 'confirmar@ejemplo.mx', 'clave1234')).toBeNull()
    const t = await registrar(cx(), 'Ana', 'nueva@ejemplo.mx', 'clave1234')
    expect(t?.accessToken).toBe('acc-1')
    const peticion = vistos.find((v) => v.ruta === '/auth/v1/signup' && v.cuerpo.email === 'nueva@ejemplo.mx')
    expect(peticion?.cuerpo.data).toEqual({ nombre: 'Ana' })
  })

  it('valida los datos antes de llamar a Supabase', async () => {
    const { registrar, iniciarSesion } = await import('../src/main/nube/auth')
    const antes = vistos.length
    await expect(registrar(cx(), '', 'a@b.mx', 'clave1234')).rejects.toMatchObject({ codigo: 'datos' })
    await expect(registrar(cx(), 'Ana', 'no-es-correo', 'clave1234')).rejects.toMatchObject({ codigo: 'datos' })
    await expect(registrar(cx(), 'Ana', 'a@b.mx', 'corta1')).rejects.toMatchObject({ codigo: 'debil' })
    await expect(registrar(cx(), 'Ana', 'a@b.mx', 'sinnumeros')).rejects.toMatchObject({ codigo: 'debil' })
    await expect(iniciarSesion(cx(), 'a@b.mx', '123')).rejects.toMatchObject({ codigo: 'debil' })
    expect(vistos.length).toBe(antes)
  })

  it('renueva con el refresh_token y detecta uno vencido', async () => {
    const { renovar } = await import('../src/main/nube/auth')
    const t = await renovar(cx(), 'ref-1')
    expect(t.accessToken).toBe('acc-2')
    await expect(renovar(cx(), 'ref-viejo')).rejects.toMatchObject({ codigo: 'sesion_vencida' })
  })

  it('cierra sesión enviando el access_token del usuario', async () => {
    const { cerrarEnServidor } = await import('../src/main/nube/auth')
    await cerrarEnServidor(cx(), 'acc-1')
    expect(vistos[vistos.length - 1]).toMatchObject({ ruta: '/auth/v1/logout?scope=local', auth: 'Bearer acc-1' })
  })
})

describe('Verificar la cuenta con código', () => {
  it('confirma el correo con el código (acepta espacios) y devuelve la sesión', async () => {
    const { verificarRegistro } = await import('../src/main/nube/auth')
    const t = await verificarRegistro(cx(), 'confirmar@ejemplo.mx', '112 233')
    expect(t.accessToken).toBe('acc-ver')
    expect(vistos[vistos.length - 1].cuerpo).toEqual({ type: 'signup', email: 'confirmar@ejemplo.mx', token: '112233' })
  })

  it('código incorrecto, datos inválidos y reenvío', async () => {
    const { verificarRegistro, reenviarVerificacion } = await import('../src/main/nube/auth')
    await expect(verificarRegistro(cx(), 'confirmar@ejemplo.mx', '999999')).rejects.toMatchObject({ codigo: 'codigo' })
    await expect(verificarRegistro(cx(), 'confirmar@ejemplo.mx', 'abc')).rejects.toMatchObject({ codigo: 'datos' })
    await reenviarVerificacion(cx(), 'confirmar@ejemplo.mx')
    expect(vistos[vistos.length - 1]).toMatchObject({ ruta: '/auth/v1/resend', cuerpo: { type: 'signup', email: 'confirmar@ejemplo.mx' } })
  })
})

describe('Recuperar la cuenta', () => {
  it('lee un código numérico o el enlace del correo (token_hash)', async () => {
    const { leerCodigoRecuperacion } = await import('../src/main/nube/auth')
    expect(leerCodigoRecuperacion(' 123 456 ')).toEqual({ token: '123456' })
    expect(leerCodigoRecuperacion('https://x.supabase.co/auth/v1/verify?token=pkce_abcdefghijklmnopqrstuvwxyz0123&type=recovery&redirect_to=https://a.mx'))
      .toEqual({ tokenHash: 'pkce_abcdefghijklmnopqrstuvwxyz0123' })
    // Enlace envuelto por Gmail
    expect(leerCodigoRecuperacion('https://www.google.com/url?q=https://x.supabase.co/auth/v1/verify%3Ftoken%3Dpkce_abcdefghijklmnopqrstuvwxyz0123%26type%3Drecovery&sa=D'))
      .toEqual({ tokenHash: 'pkce_abcdefghijklmnopqrstuvwxyz0123' })
    expect(leerCodigoRecuperacion('hola')).toBeNull()
    expect(leerCodigoRecuperacion('12')).toBeNull()
  })

  it('pide el correo de recuperación y valida el correo antes', async () => {
    const { solicitarRecuperacion } = await import('../src/main/nube/auth')
    await solicitarRecuperacion(cx(), ' ana@ejemplo.mx ')
    expect(vistos[vistos.length - 1]).toMatchObject({ ruta: '/auth/v1/recover', cuerpo: { email: 'ana@ejemplo.mx' } })
    await expect(solicitarRecuperacion(cx(), 'no-es-correo')).rejects.toMatchObject({ codigo: 'datos' })
  })

  it('con código: verifica, cambia la contraseña con el token nuevo y devuelve la sesión', async () => {
    const { restablecerContrasena } = await import('../src/main/nube/auth')
    const t = await restablecerContrasena(cx(), 'ana@ejemplo.mx', '123456', 'nueva1234')
    expect(t.accessToken).toBe('acc-rec')
    expect(vistos.find((v) => v.ruta === '/auth/v1/verify' && v.cuerpo.type === 'recovery')?.cuerpo).toEqual({ type: 'recovery', email: 'ana@ejemplo.mx', token: '123456' })
    expect(vistos[vistos.length - 1]).toMatchObject({ ruta: '/auth/v1/user', auth: 'Bearer acc-rec', cuerpo: { password: 'nueva1234' } })
  })

  it('con el enlace pegado usa token_hash y no necesita el correo', async () => {
    const { restablecerContrasena } = await import('../src/main/nube/auth')
    const t = await restablecerContrasena(cx(), '', 'https://x.supabase.co/auth/v1/verify?token=pkce_abcdefghijklmnopqrstuvwxyz0123&type=recovery', 'nueva1234')
    expect(t.usuario.correo).toBe('ana@ejemplo.mx')
  })

  it('errores: código vencido, misma contraseña y contraseña débil', async () => {
    const { restablecerContrasena } = await import('../src/main/nube/auth')
    await expect(restablecerContrasena(cx(), 'ana@ejemplo.mx', '999999', 'nueva1234')).rejects.toMatchObject({ codigo: 'codigo' })
    await expect(restablecerContrasena(cx(), 'ana@ejemplo.mx', '123456', 'clave1234')).rejects.toMatchObject({ codigo: 'debil' })
    const antes = vistos.length
    await expect(restablecerContrasena(cx(), 'ana@ejemplo.mx', '123456', 'sinnumeros')).rejects.toMatchObject({ codigo: 'debil' })
    await expect(restablecerContrasena(cx(), 'ana@ejemplo.mx', 'xx', 'nueva1234')).rejects.toMatchObject({ codigo: 'datos' })
    expect(vistos.length).toBe(antes)
  })
})

describe('Enlaces documentor:// del correo', () => {
  it('lee la sesión o el error que Supabase pone en el fragmento', async () => {
    const { leerEnlaceAuth, enlaceEnArgumentos } = await import('../src/main/enlaces')
    const e = leerEnlaceAuth('documentor://auth#access_token=acc&expires_at=1900000000&expires_in=3600&refresh_token=ref&token_type=bearer&type=recovery')
    expect(e).toEqual({ ok: true, tipo: 'recovery', accessToken: 'acc', refreshToken: 'ref', expiraEn: 1_900_000_000_000 })
    expect(leerEnlaceAuth('documentor://auth#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'))
      .toEqual({ ok: false, codigo: 'otp_expired', descripcion: 'Email link is invalid or has expired' })
    expect(leerEnlaceAuth('https://evil.mx/auth#access_token=a&refresh_token=b')).toBeNull()
    expect(leerEnlaceAuth('documentor://otra#access_token=a&refresh_token=b')).toBeNull()
    expect(enlaceEnArgumentos(['C:/DocuMentor.exe', '--x', 'documentor://auth#a=1'])).toBe('documentor://auth#a=1')
    expect(enlaceEnArgumentos(['C:/DocuMentor.exe'])).toBeNull()
  })

  it('solo acepta enlaces que este equipo pidió para ese correo y siguen vigentes', async () => {
    const { pendienteQueCoincide } = await import('../src/main/nube/auth')
    const ahora = Date.UTC(2026, 11, 4, 12)
    const lista = [{ correo: 'ana@ejemplo.mx', tipo: 'recovery' as const, desde: ahora - 3_600_000 }, { correo: 'leo@ejemplo.mx', tipo: 'signup' as const, desde: ahora - 5 * 86_400_000 }]
    expect(pendienteQueCoincide(lista, 'ANA@ejemplo.mx ', 'recovery', ahora)).toBeTruthy()
    expect(pendienteQueCoincide(lista, 'ana@ejemplo.mx', 'signup', ahora)).toBeNull()
    expect(pendienteQueCoincide(lista, 'otra@ejemplo.mx', 'recovery', ahora)).toBeNull()
    expect(pendienteQueCoincide(lista, 'leo@ejemplo.mx', 'signup', ahora)).toBeTruthy()
    expect(pendienteQueCoincide(lista, 'ana@ejemplo.mx', 'recovery', ahora + 2 * 86_400_000)).toBeNull()
  })

  it('pide los correos con redirect_to=documentor://auth y valida el token del enlace', async () => {
    const { solicitarRecuperacion, obtenerUsuario } = await import('../src/main/nube/auth')
    await solicitarRecuperacion({ ...cx(), redireccion: 'documentor://auth' }, 'ana@ejemplo.mx')
    expect(vistos[vistos.length - 1].ruta).toBe('/auth/v1/recover?redirect_to=documentor%3A%2F%2Fauth')
    expect((await obtenerUsuario(cx(), 'acc-enlace')).correo).toBe('ana@ejemplo.mx')
    await expect(obtenerUsuario(cx(), 'falso')).rejects.toMatchObject({ http: 401 })
  })
})

describe('Sesión cifrada (credenciales.ts)', () => {
  // Cifrador de prueba: invierte los bytes. El real es safeStorage (DPAPI).
  const cifrador = {
    disponible: () => true,
    cifrar: (t: string) => Buffer.from(t, 'utf8').reverse(),
    descifrar: (b: Buffer) => Buffer.from(b).reverse().toString('utf8')
  }
  const tokens = {
    accessToken: 'acc-secreto', refreshToken: 'ref-secreto', expiraEn: 1_900_000_000_000,
    usuario: { id: USUARIO.id, correo: 'ana@ejemplo.mx', nombre: 'Ana', avatarUrl: null, creadoEn: null }
  }

  it('guarda los tokens cifrados (no en texto plano) y los recupera', async () => {
    const { empaquetarSesion, desempaquetarSesion } = await import('../src/main/credenciales')
    const guardado = empaquetarSesion(tokens, cifrador)!
    expect(guardado).toBeTruthy()
    expect(Buffer.from(guardado, 'base64').toString('utf8')).not.toContain('acc-secreto')
    expect(desempaquetarSesion(guardado, cifrador)).toEqual(tokens)
  })

  it('sin cifrado disponible no guarda nada y descarta datos dañados', async () => {
    const { empaquetarSesion, desempaquetarSesion } = await import('../src/main/credenciales')
    expect(empaquetarSesion(tokens, { ...cifrador, disponible: () => false })).toBeNull()
    expect(desempaquetarSesion('no-es-base64-valido', cifrador)).toBeNull()
    expect(desempaquetarSesion(Buffer.from(cifrador.cifrar('{"accessToken":1}')).toString('base64'), cifrador)).toBeNull()
  })

  it('la interfaz solo recibe datos públicos (sin tokens)', async () => {
    const { publica } = await import('../src/main/nube/auth')
    const p = publica(tokens)
    expect(p).toEqual({ id: USUARIO.id, nombre: 'Ana', correo: 'ana@ejemplo.mx', avatarUrl: null, creadoEn: null })
    expect(JSON.stringify(p)).not.toMatch(/secreto/)
  })
})
