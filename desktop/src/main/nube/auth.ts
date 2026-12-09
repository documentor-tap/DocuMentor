/**
 * Cuentas de usuario con Supabase Auth (GoTrue, /auth/v1) · v2.1.
 *
 * - Registro, inicio de sesión, renovación del token y cierre de sesión por HTTP, sin SDK.
 * - Verificar la cuenta y restablecer la contraseña desde el correo:
 *   · el enlace del correo redirige a documentor://auth y Windows abre la app (enlaces.ts); la sesión del enlace
 *     solo se acepta si ese correo pidió el enlace desde este equipo (enlacesPendientes);
 *   · respaldo: pegar en la app el enlace o un código (plantillas con código en supabase/plantillas/).
 * - access_token y refresh_token se guardan cifrados con safeStorage (credenciales.ts) y nunca
 *   cruzan el puente hacia la interfaz: ella solo recibe nombre, correo y avatar (SesionUsuario).
 * - La app sigue funcionando sin cuenta (modo x-device-id, compatible con la v1.2).
 */
import type { SesionUsuario } from '@shared/tipos'
import {
  correoValido, desempaquetarSesion, empaquetarSesion, type Cifrador, type TokensSesion
} from '../credenciales'
import {
  cifradorSistema, configNube, enlacesPendientes, guardarEnlacesPendientes, guardarSesionCifrada, nubeConfigurada, sesionGuardada,
  type EnlacePendiente
} from '../configuracion'
import { leerEnlaceAuth, REDIRECCION_AUTH } from '../enlaces'
import { clasificarErrorRed, pedir } from '../red'
import { registrarEvento } from '../sistema'
import { fotoLocal, fotoMostrable } from './fotoPerfil'

export interface ConexionAuth {
  url: string
  claveAnonima: string
  /** A dónde manda Supabase después de abrir el enlace del correo (documentor://auth). */
  redireccion?: string
}

const conRedireccion = (cx: ConexionAuth, ruta: string) => cx.redireccion ? `${ruta}?redirect_to=${encodeURIComponent(cx.redireccion)}` : ruta

export class ErrorAuth extends Error {
  constructor(mensaje: string, readonly codigo: string, readonly http: number | null = null) {
    super(mensaje)
  }
}

const TIEMPO_MAXIMO_MS = 20_000
/** Se renueva el access_token si le queda menos de este margen. */
const MARGEN_RENOVACION_MS = 90_000
export const MINIMO_CONTRASENA = 8

// ------------------------------------------------------------------ cliente HTTP (puro, se prueba con un servidor local)

function mensajeDeError(estado: number, cuerpo: any): ErrorAuth {
  const codigo = String(cuerpo?.error_code ?? cuerpo?.code ?? cuerpo?.error ?? '')
  const texto = String(cuerpo?.msg ?? cuerpo?.error_description ?? cuerpo?.message ?? '')
  const t = `${codigo} ${texto}`.toLowerCase()
  if (t.includes('refresh_token') || t.includes('refresh token') || t.includes('session_not_found') || t.includes('session_expired')) {
    return new ErrorAuth('La sesión venció. Vuelve a iniciar sesión.', 'sesion_vencida', estado)
  }
  if (t.includes('invalid_credentials') || t.includes('invalid login') || t.includes('invalid_grant')) {
    return new ErrorAuth('Correo o contraseña incorrectos.', 'credenciales', estado)
  }
  if (t.includes('otp_expired') || t.includes('token has expired') || t.includes('invalid otp') || t.includes('otp_disabled') || t.includes('is invalid or has expired')) {
    return new ErrorAuth('El código no es correcto o ya venció. Revisa el último correo o pide un código nuevo.', 'codigo', estado)
  }
  if (t.includes('same_password') || t.includes('should be different')) {
    return new ErrorAuth('La nueva contraseña debe ser distinta de la anterior.', 'debil', estado)
  }
  if (t.includes('email_not_confirmed') || t.includes('not confirmed')) {
    return new ErrorAuth('Aún no confirmas tu correo. Escribe el código de verificación que te enviamos (o pide uno nuevo).', 'sin_confirmar', estado)
  }
  if (t.includes('user_already_exists') || t.includes('already registered')) {
    return new ErrorAuth('Ese correo ya tiene una cuenta. Usa «Iniciar sesión».', 'existe', estado)
  }
  if (t.includes('weak_password') || t.includes('password should')) {
    return new ErrorAuth(`La contraseña es débil: usa al menos ${MINIMO_CONTRASENA} caracteres, con letras y números.`, 'debil', estado)
  }
  if (t.includes('signup_disabled') || t.includes('signups not allowed')) {
    return new ErrorAuth('El registro de cuentas está desactivado en este proyecto de Supabase.', 'registro_desactivado', estado)
  }
  if (estado === 429 || t.includes('rate_limit') || t.includes('rate limit')) {
    return new ErrorAuth('Demasiados intentos seguidos. Espera unos minutos y vuelve a intentarlo.', 'limite', estado)
  }
  if (estado === 401 || estado === 403) {
    return new ErrorAuth(`La nube rechazó la solicitud (código ${estado}). Si sigue pasando, avisa a quien administra DocuMentor.`, 'clave', estado)
  }
  if (estado >= 500) return new ErrorAuth(`El servicio de cuentas de Supabase respondió ${estado}. Intenta más tarde.`, 'servidor', estado)
  return new ErrorAuth(texto ? `Supabase: ${texto.slice(0, 200)}` : `Supabase respondió ${estado}.`, codigo || 'otro', estado)
}

async function llamar(cx: ConexionAuth, metodo: 'GET' | 'POST' | 'PUT', ruta: string, cuerpo?: unknown, token?: string): Promise<any> {
  let r: Response
  try {
    r = await pedir(`${cx.url}/auth/v1/${ruta}`, {
      method: metodo,
      headers: {
        apikey: cx.claveAnonima,
        Authorization: `Bearer ${token ?? cx.claveAnonima}`,
        Accept: 'application/json',
        ...(cuerpo !== undefined ? { 'Content-Type': 'application/json; charset=utf-8' } : {})
      },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS)
    })
  } catch (e) {
    const { tipo, detalle } = clasificarErrorRed(e)
    if (tipo === 'tiempo') throw new ErrorAuth('Supabase no respondió a tiempo. Revisa tu conexión.', 'sin_conexion')
    if (tipo === 'certificado') throw new ErrorAuth('No se pudo comprobar que la conexión con la nube sea segura (¿un antivirus revisa tus conexiones de Internet?).', 'sin_conexion')
    throw new ErrorAuth(`Sin conexión con Supabase${detalle ? ` (${detalle})` : ''}.`, 'sin_conexion')
  }
  const texto = await r.text()
  let json: any = null
  try { json = texto.trim() ? JSON.parse(texto) : null } catch { json = null }
  if (!r.ok) throw mensajeDeError(r.status, json)
  return json
}

function usuarioDe(u: any): TokensSesion['usuario'] {
  if (!u || typeof u.id !== 'string') throw new ErrorAuth('Supabase no devolvió los datos del usuario.', 'otro')
  const meta = u.user_metadata ?? {}
  const correo = typeof u.email === 'string' ? u.email : ''
  return {
    id: u.id,
    correo,
    nombre: typeof meta.nombre === 'string' && meta.nombre.trim() ? meta.nombre.trim() : correo.split('@')[0],
    avatarUrl: typeof meta.avatar_url === 'string' && meta.avatar_url ? meta.avatar_url : null,
    creadoEn: typeof u.created_at === 'string' ? u.created_at : null
  }
}

export function tokensDe(json: any, ahora = Date.now()): TokensSesion {
  if (typeof json?.access_token !== 'string' || typeof json?.refresh_token !== 'string') {
    throw new ErrorAuth('Supabase no devolvió una sesión válida.', 'otro')
  }
  const expira = typeof json.expires_at === 'number' ? json.expires_at * 1000
    : ahora + (typeof json.expires_in === 'number' ? json.expires_in : 3600) * 1000
  return { accessToken: json.access_token, refreshToken: json.refresh_token, expiraEn: expira, usuario: usuarioDe(json.user) }
}

export function validarRegistro(nombre: string, correo: string, contrasena: string): void {
  if (!nombre.trim()) throw new ErrorAuth('Escribe tu nombre.', 'datos')
  if (nombre.trim().length > 80) throw new ErrorAuth('El nombre es demasiado largo (máximo 80 caracteres).', 'datos')
  if (!correoValido(correo)) throw new ErrorAuth('Escribe un correo válido.', 'datos')
  validarContrasenaNueva(contrasena)
}

/** Reglas para una contraseña nueva (registro o recuperación). */
export function validarContrasenaNueva(contrasena: string): void {
  if (contrasena.length < MINIMO_CONTRASENA) throw new ErrorAuth(`La contraseña necesita al menos ${MINIMO_CONTRASENA} caracteres.`, 'debil')
  if (contrasena.length > 72) throw new ErrorAuth('La contraseña es demasiado larga (máximo 72 caracteres).', 'datos')
  if (!/[A-Za-z]/.test(contrasena) || !/[0-9]/.test(contrasena)) {
    throw new ErrorAuth('La contraseña debe combinar letras y números.', 'debil')
  }
}

export function validarAcceso(correo: string, contrasena: string): void {
  if (!correoValido(correo)) throw new ErrorAuth('Escribe un correo válido.', 'datos')
  if (contrasena.length < MINIMO_CONTRASENA) throw new ErrorAuth(`La contraseña necesita al menos ${MINIMO_CONTRASENA} caracteres.`, 'debil')
  if (contrasena.length > 72) throw new ErrorAuth('La contraseña es demasiado larga (máximo 72 caracteres).', 'datos')
}

/** Crea la cuenta. Devuelve null si Supabase pide confirmar el correo (no hay sesión todavía). */
export async function registrar(cx: ConexionAuth, nombre: string, correo: string, contrasena: string): Promise<TokensSesion | null> {
  validarRegistro(nombre, correo, contrasena)
  const json = await llamar(cx, 'POST', conRedireccion(cx, 'signup'), { email: correo.trim(), password: contrasena, data: { nombre: nombre.trim() } })
  if (typeof json?.access_token === 'string') return tokensDe(json)
  // Con confirmación de correo activa, GoTrue responde el usuario sin sesión. Si el correo ya
  // estaba registrado, por privacidad responde un usuario con identities vacío.
  const usuario = json?.user ?? json
  if (Array.isArray(usuario?.identities) && usuario.identities.length === 0) {
    throw new ErrorAuth('Ese correo ya tiene una cuenta. Usa «Iniciar sesión».', 'existe')
  }
  return null
}

export async function iniciarSesion(cx: ConexionAuth, correo: string, contrasena: string): Promise<TokensSesion> {
  validarAcceso(correo, contrasena)
  return tokensDe(await llamar(cx, 'POST', 'token?grant_type=password', { email: correo.trim(), password: contrasena }))
}

export async function renovar(cx: ConexionAuth, refreshToken: string): Promise<TokensSesion> {
  return tokensDe(await llamar(cx, 'POST', 'token?grant_type=refresh_token', { refresh_token: refreshToken }))
}

/** Pide a Supabase el correo de recuperación. Por privacidad responde igual exista o no la cuenta. */
export async function solicitarRecuperacion(cx: ConexionAuth, correo: string): Promise<void> {
  if (!correoValido(correo)) throw new ErrorAuth('Escribe un correo válido.', 'datos')
  await llamar(cx, 'POST', conRedireccion(cx, 'recover'), { email: correo.trim() })
}

/**
 * Lo que el usuario pegó del correo de recuperación:
 * - un código numérico ({{ .Token }} en la plantilla de Supabase), o
 * - el enlace completo (…/auth/v1/verify?token=…&type=recovery), del que se toma el token_hash.
 */
export function leerCodigoRecuperacion(pegado: string): { token: string } | { tokenHash: string } | null {
  const t = pegado.trim()
  const digitos = t.replace(/\s+/g, '')
  if (/^\d{6,10}$/.test(digitos)) return { token: digitos }
  // Gmail u Outlook pueden envolver el enlace (google.com/url?q=…): se decodifica antes de buscar el token
  let decodificado = t
  for (let i = 0; i < 2; i++) { try { decodificado = decodeURIComponent(decodificado) } catch { break } }
  const enlace = /[?&#](?:token_hash|token)=([A-Za-z0-9_-]{16,200})/.exec(decodificado)
  if (enlace) return { tokenHash: enlace[1] }
  if (/^[A-Za-z0-9_-]{30,200}$/.test(t)) return { tokenHash: t }
  return null
}

/** Verifica el código o enlace de recuperación, cambia la contraseña y devuelve la sesión nueva. */
export async function restablecerContrasena(cx: ConexionAuth, correo: string, pegado: string, nueva: string): Promise<TokensSesion> {
  const codigo = leerCodigoRecuperacion(pegado)
  if (!codigo) throw new ErrorAuth('Pega el código de tu correo o el enlace completo de «Restablecer contraseña».', 'datos')
  if ('token' in codigo && !correoValido(correo)) throw new ErrorAuth('Escribe el correo de tu cuenta.', 'datos')
  validarContrasenaNueva(nueva)
  const cuerpo = 'token' in codigo
    ? { type: 'recovery', email: correo.trim(), token: codigo.token }
    : { type: 'recovery', token_hash: codigo.tokenHash }
  const sesion = tokensDe(await llamar(cx, 'POST', 'verify', cuerpo))
  const usuario = await llamar(cx, 'PUT', 'user', { password: nueva }, sesion.accessToken)
  return { ...sesion, usuario: usuario?.id ? usuarioDe(usuario) : sesion.usuario }
}

/** Código numérico del correo (6 a 10 dígitos; se ignoran espacios y guiones). */
export function leerCodigoNumerico(pegado: string): string | null {
  const d = pegado.replace(/[\s-]+/g, '')
  return /^\d{6,10}$/.test(d) ? d : null
}

/** Confirma el correo de una cuenta nueva con el código o el enlace pegado y devuelve la sesión. */
export async function verificarRegistro(cx: ConexionAuth, correo: string, pegado: string): Promise<TokensSesion> {
  const codigo = leerCodigoRecuperacion(pegado)
  if (!codigo) throw new ErrorAuth('Pega el enlace del correo de verificación (o escribe el código).', 'datos')
  if ('token' in codigo && !correoValido(correo)) throw new ErrorAuth('Escribe el correo de tu cuenta.', 'datos')
  const cuerpo = 'token' in codigo ? { type: 'signup', email: correo.trim(), token: codigo.token } : { type: 'signup', token_hash: codigo.tokenHash }
  return tokensDe(await llamar(cx, 'POST', 'verify', cuerpo))
}

/** Datos del usuario dueño de un access_token (valida el token contra el proyecto). */
export async function obtenerUsuario(cx: ConexionAuth, accessToken: string): Promise<TokensSesion['usuario']> {
  return usuarioDe(await llamar(cx, 'GET', 'user', undefined, accessToken))
}

/** Cambia la contraseña del usuario de esa sesión. */
export async function actualizarContrasena(cx: ConexionAuth, accessToken: string, nueva: string): Promise<void> {
  validarContrasenaNueva(nueva)
  await llamar(cx, 'PUT', 'user', { password: nueva }, accessToken)
}

const VIGENCIA_PENDIENTE: Record<EnlacePendiente['tipo'], number> = { signup: 7 * 86_400_000, recovery: 86_400_000 }

/** ¿Este correo pidió desde este equipo un enlace de ese tipo y sigue vigente? */
export function pendienteQueCoincide(lista: readonly EnlacePendiente[], correo: string, tipo: string, ahora = Date.now()): EnlacePendiente | null {
  const c = correo.trim().toLowerCase()
  const t = tipo === 'recovery' ? 'recovery' : 'signup'
  return lista.find((p) => p.correo === c && p.tipo === t && ahora - p.desde <= VIGENCIA_PENDIENTE[t]) ?? null
}

/** Vuelve a enviar el código de verificación de una cuenta sin confirmar. */
export async function reenviarVerificacion(cx: ConexionAuth, correo: string): Promise<void> {
  if (!correoValido(correo)) throw new ErrorAuth('Escribe un correo válido.', 'datos')
  await llamar(cx, 'POST', conRedireccion(cx, 'resend'), { type: 'signup', email: correo.trim() })
}

export async function cerrarEnServidor(cx: ConexionAuth, accessToken: string): Promise<void> {
  await llamar(cx, 'POST', 'logout?scope=local', undefined, accessToken)
}

// ------------------------------------------------------------------ sesión de esta app

let memoria: TokensSesion | null | undefined
let renovando: Promise<TokensSesion | null> | null = null

function cifrador(): Cifrador {
  return cifradorSistema
}

function conexion(): ConexionAuth {
  const cfg = configNube()
  if (!nubeConfigurada(cfg)) throw new ErrorAuth('Esta versión no tiene configurado Supabase: las cuentas no están disponibles.', 'sin_configurar')
  return { url: cfg.url, claveAnonima: cfg.claveAnonima, redireccion: REDIRECCION_AUTH }
}

function anotarPendiente(correo: string, tipo: EnlacePendiente['tipo']): void {
  const c = correo.trim().toLowerCase()
  try {
    guardarEnlacesPendientes([...enlacesPendientes().filter((p) => !(p.correo === c && p.tipo === tipo)), { correo: c, tipo, desde: Date.now() }])
  } catch { /* sin config: el enlace se podrá pegar a mano */ }
}

function quitarPendiente(correo: string, tipo: EnlacePendiente['tipo']): void {
  const c = correo.trim().toLowerCase()
  try { guardarEnlacesPendientes(enlacesPendientes().filter((p) => !(p.correo === c && p.tipo === tipo))) } catch { /* nada */ }
}

function recordar(t: TokensSesion | null): void {
  memoria = t
  try {
    guardarSesionCifrada(t ? empaquetarSesion(t, cifrador()) : null)
  } catch {
    // sin almacén cifrado: la sesión dura mientras la app esté abierta
  }
}

export function sesionLocal(): TokensSesion | null {
  if (memoria === undefined) {
    try {
      memoria = desempaquetarSesion(sesionGuardada(), cifrador())
    } catch {
      memoria = null
    }
  }
  return memoria
}

export function publica(t: TokensSesion | null): SesionUsuario | null {
  if (!t) return null
  // La foto que el usuario eligió en Perfil (v2.3) manda sobre la de los metadatos de Auth
  const local = fotoLocal(t.usuario.id)
  const avatarUrl = local !== undefined ? local : fotoMostrable(t.usuario.avatarUrl)
  return { id: t.usuario.id, nombre: t.usuario.nombre, correo: t.usuario.correo, avatarUrl, creadoEn: t.usuario.creadoEn }
}

/**
 * Devuelve una sesión con access_token vigente (la renueva si hace falta) o null si no hay sesión.
 * Si el refresh_token ya no sirve, cierra la sesión local; si solo falla la red, conserva la sesión
 * y devuelve null para que la sincronización use el modo por dispositivo.
 */
export async function sesionVigente(): Promise<TokensSesion | null> {
  const t = sesionLocal()
  if (!t) return null
  if (t.expiraEn - Date.now() > MARGEN_RENOVACION_MS) return t
  renovando ??= (async () => {
    try {
      const nueva = await renovar(conexion(), t.refreshToken)
      recordar(nueva)
      return nueva
    } catch (e) {
      if (e instanceof ErrorAuth && (e.codigo === 'sesion_vencida' || e.codigo === 'credenciales')) {
        recordar(null)
        registrarEvento('cuenta', 'error', 'La sesión venció; vuelve a iniciar sesión.')
      }
      return null
    } finally {
      renovando = null
    }
  })()
  return renovando
}

export async function crearCuenta(nombre: string, correo: string, contrasena: string): Promise<{ sesion: SesionUsuario | null; mensaje: string }> {
  const t = await registrar(conexion(), nombre, correo, contrasena)
  if (!t) {
    anotarPendiente(correo, 'signup')
    registrarEvento('cuenta', 'info', 'Cuenta creada; falta confirmar el correo.')
    return { sesion: null, mensaje: `Te enviamos un correo a ${correo.trim()}. Abre su enlace en este equipo y DocuMentor se abrirá con tu cuenta lista.` }
  }
  recordar(t)
  registrarEvento('cuenta', 'ok', 'Cuenta creada e iniciada.')
  return { sesion: publica(t), mensaje: `Bienvenido, ${t.usuario.nombre}.` }
}

export async function entrar(correo: string, contrasena: string): Promise<{ sesion: SesionUsuario | null; mensaje: string }> {
  const t = await iniciarSesion(conexion(), correo, contrasena)
  recordar(t)
  registrarEvento('cuenta', 'ok', 'Sesión iniciada.')
  return { sesion: publica(t), mensaje: `Hola de nuevo, ${t.usuario.nombre}.` }
}

export async function confirmarCuenta(correo: string, codigo: string): Promise<{ sesion: SesionUsuario | null; mensaje: string }> {
  const t = await verificarRegistro(conexion(), correo, codigo)
  recordar(t)
  quitarPendiente(t.usuario.correo, 'signup')
  registrarEvento('cuenta', 'ok', 'Correo verificado; sesión iniciada.')
  return { sesion: publica(t), mensaje: `¡Cuenta verificada! Bienvenido, ${t.usuario.nombre}.` }
}

export async function reenviarCodigo(correo: string): Promise<{ mensaje: string }> {
  await reenviarVerificacion(conexion(), correo)
  anotarPendiente(correo, 'signup')
  return { mensaje: `Te enviamos otro correo a ${correo.trim()}. Usa el enlace del correo más reciente.` }
}

export async function pedirRecuperacion(correo: string): Promise<{ mensaje: string }> {
  await solicitarRecuperacion(conexion(), correo)
  anotarPendiente(correo, 'recovery')
  registrarEvento('cuenta', 'info', 'Se pidió el correo para recuperar la cuenta.')
  return { mensaje: `Si ${correo.trim()} tiene una cuenta, te llegará un correo. Abre su enlace «Reset password» en este equipo y DocuMentor se abrirá para que elijas tu nueva contraseña.` }
}

export async function recuperar(correo: string, pegado: string, nueva: string): Promise<{ sesion: SesionUsuario | null; mensaje: string }> {
  const t = await restablecerContrasena(conexion(), correo, pegado, nueva)
  recordar(t)
  quitarPendiente(t.usuario.correo, 'recovery')
  registrarEvento('cuenta', 'ok', 'Contraseña restablecida; sesión iniciada.')
  return { sesion: publica(t), mensaje: `Listo, ${t.usuario.nombre}: tu contraseña cambió y ya iniciaste sesión.` }
}

/**
 * Sesión que llega por documentor://auth (Windows abrió la app desde el enlace del correo).
 * Se valida el token con Supabase y solo se acepta si ese correo pidió el enlace desde este equipo:
 * así una página ajena no puede abrir la app con la sesión de otra cuenta.
 */
export async function sesionDesdeEnlace(url: string): Promise<{ tipo: 'recovery' | 'signup'; sesion: SesionUsuario | null; mensaje: string }> {
  const enlace = leerEnlaceAuth(url)
  if (!enlace) throw new ErrorAuth('El enlace no es de DocuMentor o está incompleto.', 'datos')
  if (!enlace.ok) {
    const vencido = /expired|otp|invalid|access_denied/i.test(`${enlace.codigo} ${enlace.descripcion}`)
    throw new ErrorAuth(vencido ? 'El enlace del correo ya se usó o venció. Pide otro correo desde la app.' : `Supabase: ${enlace.descripcion || enlace.codigo}`, 'codigo')
  }
  const cx = conexion()
  const usuario = await obtenerUsuario(cx, enlace.accessToken)
  const tipo = enlace.tipo === 'recovery' ? 'recovery' : 'signup'
  if (!pendienteQueCoincide(enlacesPendientes(), usuario.correo, tipo)) {
    registrarEvento('cuenta', 'error', 'Se rechazó un enlace de cuenta que no se pidió desde este equipo.')
    throw new ErrorAuth('Ese enlace no se pidió desde esta app. Pide el correo desde DocuMentor en este equipo y vuelve a abrirlo.', 'no_pedido')
  }
  const t: TokensSesion = { accessToken: enlace.accessToken, refreshToken: enlace.refreshToken, expiraEn: enlace.expiraEn, usuario }
  recordar(t)
  quitarPendiente(usuario.correo, tipo)
  registrarEvento('cuenta', 'ok', tipo === 'recovery' ? 'Enlace de recuperación abierto; falta la nueva contraseña.' : 'Correo verificado desde el enlace.')
  return {
    tipo,
    sesion: publica(t),
    mensaje: tipo === 'recovery' ? `Hola, ${usuario.nombre}: elige tu nueva contraseña.` : `¡Cuenta verificada! Bienvenido, ${usuario.nombre}.`
  }
}

/** Cambia la contraseña de la sesión actual (después de abrir el enlace de recuperación). */
export async function cambiarContrasena(nueva: string): Promise<{ mensaje: string }> {
  const t = await sesionVigente()
  if (!t) throw new ErrorAuth('Tu sesión venció. Pide otro correo de recuperación.', 'sesion_vencida')
  await actualizarContrasena(conexion(), t.accessToken, nueva)
  registrarEvento('cuenta', 'ok', 'Contraseña cambiada.')
  return { mensaje: 'Tu contraseña cambió. Úsala la próxima vez que inicies sesión.' }
}

export async function salir(): Promise<void> {
  const t = sesionLocal()
  recordar(null)
  registrarEvento('cuenta', 'info', 'Sesión cerrada en este equipo.')
  if (!t) return
  try {
    await cerrarEnServidor(conexion(), t.accessToken)
  } catch {
    // el token local ya se borró; si el servidor no respondió, el token vence solo
  }
}

/** Solo para pruebas: olvida la sesión en memoria. */
export function _reiniciarMemoria(): void {
  memoria = undefined
  renovando = null
}
