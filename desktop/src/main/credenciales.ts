/**
 * Limpieza y validación de credenciales pegadas por el usuario o incluidas al compilar.
 * Sin dependencias de Electron para poder probarlo con vitest.
 */

/** Espacios, saltos de línea y caracteres invisibles (zero-width, BOM, NBSP) que se cuelan al copiar. */
const INVISIBLES = /[\s​-‍⁠﻿ ]+/g
const COMILLAS = /^["'“”‘’`]+|["'“”‘’`]+$/g

export function limpiarClave(clave: string | null | undefined): string {
  let c = (clave ?? '').replace(INVISIBLES, '')
  c = c.replace(COMILLAS, '')
  if (/^bearer/i.test(c)) c = c.slice(6)
  return c.replace(COMILLAS, '')
}

export interface UrlNormalizada {
  url: string            // origen limpio, p. ej. https://abcd.supabase.co (vacío si no es válida)
  error: string | null
  corregida: boolean     // true si se quitó /rest/v1, espacios, etc.
}

/**
 * Acepta lo que el usuario suele pegar y devuelve solo el origen del proyecto:
 *   " https://abcd.supabase.co/rest/v1/ "      → https://abcd.supabase.co
 *   "abcd.supabase.co"                           → https://abcd.supabase.co
 *   "https://supabase.com/dashboard/project/abcd" → https://abcd.supabase.co
 */
export function normalizarUrlSupabase(entrada: string | null | undefined): UrlNormalizada {
  const original = entrada ?? ''
  let t = original.replace(INVISIBLES, '').replace(COMILLAS, '')
  if (!t) return { url: '', error: null, corregida: false }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) t = 'https://' + t
  let u: URL
  try {
    u = new URL(t)
  } catch {
    return { url: '', error: `La URL de Supabase no es válida: «${original.trim().slice(0, 80)}».`, corregida: false }
  }
  // URL del panel web en lugar de la del proyecto
  const panel = /^\/dashboard\/project\/([a-z0-9]{10,40})/i.exec(u.pathname)
  if (/(^|\.)supabase\.com$/i.test(u.hostname) && panel) {
    return { url: `https://${panel[1].toLowerCase()}.supabase.co`, error: null, corregida: true }
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(u.hostname)
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) {
    return { url: '', error: 'La URL de Supabase debe empezar con https://.', corregida: false }
  }
  if (u.username || u.password) return { url: '', error: 'La URL de Supabase no debe incluir usuario ni contraseña.', corregida: false }
  const ruta = u.pathname.replace(/\/+$/, '')
  // Se acepta /rest/v1 (y cualquier tabla después) porque es lo que más se pega por error
  if (ruta && !/^\/rest\/v1(\/.*)?$/i.test(ruta)) {
    return { url: '', error: `La URL debe ser solo la del proyecto (https://<id>.supabase.co), sin «${ruta}».`, corregida: false }
  }
  const url = `${u.protocol}//${u.host.toLowerCase()}`
  return { url, error: null, corregida: url !== original.trim() }
}

export interface AnalisisClaveAnon {
  clave: string
  error: string | null
  /** Referencia del proyecto que trae la clave JWT (campo "ref"), si se puede leer. */
  proyecto: string | null
}

function cargaJwt(clave: string): Record<string, unknown> | null {
  const partes = clave.split('.')
  if (partes.length !== 3) return null
  try {
    const b64 = partes[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'))
    return json && typeof json === 'object' ? json : null
  } catch {
    return null
  }
}

/** Limpia la clave anónima y rechaza las que nunca deben ir dentro de la app (service_role / secret). */
export function analizarClaveAnon(entrada: string | null | undefined): AnalisisClaveAnon {
  const clave = limpiarClave(entrada)
  if (!clave) return { clave: '', error: null, proyecto: null }
  if (/^sb_secret_/i.test(clave)) {
    return { clave: '', error: 'Es una clave secreta (sb_secret_…). La app solo debe usar la clave pública/anon.', proyecto: null }
  }
  if (/^sb_publishable_/i.test(clave)) return { clave, error: null, proyecto: null }
  const carga = cargaJwt(clave)
  if (!carga) {
    return { clave, error: 'La clave anónima no tiene el formato esperado (eyJ… o sb_publishable_…). Puede estar incompleta.', proyecto: null }
  }
  if (carga.role === 'service_role') {
    return { clave: '', error: 'Es la clave service_role. Nunca debe ir en la app: usa la clave anon.', proyecto: null }
  }
  return { clave, error: null, proyecto: typeof carga.ref === 'string' ? carga.ref : null }
}

/** Subdominio del proyecto en https://<ref>.supabase.co, o null si es otro dominio. */
export function proyectoDeUrl(url: string): string | null {
  return /^https:\/\/([a-z0-9]+)\.supabase\.co$/i.exec(url)?.[1]?.toLowerCase() ?? null
}

// ------------------------------------------------------------------ sesión de Supabase Auth (v2.1)

/** Tokens de la sesión. Solo viven en el proceso principal; la interfaz nunca los recibe. */
export interface TokensSesion {
  accessToken: string
  refreshToken: string
  /** Epoch ms en que vence el access_token. */
  expiraEn: number
  usuario: { id: string; correo: string; nombre: string; avatarUrl: string | null; creadoEn: string | null }
}

/** Cifrado del sistema (safeStorage de Electron: DPAPI en Windows). Se inyecta para poder probarlo. */
export interface Cifrador {
  disponible(): boolean
  cifrar(texto: string): Buffer
  descifrar(datos: Buffer): string
}

/** Cifra la sesión completa en base64. Sin cifrado disponible no se guarda nada (la sesión dura lo que la app). */
export function empaquetarSesion(t: TokensSesion, cifrador: Cifrador): string | null {
  if (!cifrador.disponible()) return null
  return cifrador.cifrar(JSON.stringify({ v: 1, ...t })).toString('base64')
}

export function desempaquetarSesion(guardado: string | null | undefined, cifrador: Cifrador): TokensSesion | null {
  if (!guardado || !cifrador.disponible()) return null
  try {
    const d = JSON.parse(cifrador.descifrar(Buffer.from(guardado, 'base64')))
    const u = d?.usuario
    if (typeof d?.accessToken !== 'string' || typeof d?.refreshToken !== 'string' || !d.refreshToken) return null
    if (!u || typeof u.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(u.id)) return null
    return {
      accessToken: d.accessToken,
      refreshToken: d.refreshToken,
      expiraEn: Number(d.expiraEn) || 0,
      usuario: {
        id: u.id, correo: String(u.correo ?? ''), nombre: String(u.nombre ?? ''),
        avatarUrl: typeof u.avatarUrl === 'string' && u.avatarUrl ? u.avatarUrl : null,
        creadoEn: typeof u.creadoEn === 'string' ? u.creadoEn : null
      }
    }
  } catch {
    return null
  }
}

/** Formato mínimo de correo para validar antes de llamar a Supabase. */
export const correoValido = (c: string): boolean => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(c.trim())
