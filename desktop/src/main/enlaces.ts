/**
 * Enlaces documentor:// (v2.1).
 * Los correos de Supabase (verificar cuenta y restablecer contraseña) redirigen a documentor://auth#access_token=…
 * Windows abre DocuMentor con ese enlace; aquí se registra el protocolo y se lee el enlace (funciones puras).
 * La sesión que trae el enlace se valida en nube/auth.ts (solo se acepta si se pidió desde este equipo).
 */
import { resolve } from 'node:path'

export const ESQUEMA = 'documentor'
export const REDIRECCION_AUTH = `${ESQUEMA}://auth`

export type EnlaceAuth =
  | { ok: true; tipo: string; accessToken: string; refreshToken: string; expiraEn: number }
  | { ok: false; codigo: string; descripcion: string }

/** Registra documentor:// para esta app (en desarrollo, con la ruta del proyecto). */
export function registrarProtocolo(app: Electron.App): boolean {
  if (process.env.DOCUMENTOR_PERFIL) return false   // pruebas automáticas: no tocar el registro de Windows
  if (process.defaultApp && process.argv.length >= 2) {
    return app.setAsDefaultProtocolClient(ESQUEMA, process.execPath, [resolve(process.argv[1])])
  }
  return app.setAsDefaultProtocolClient(ESQUEMA)
}

/** Busca un enlace documentor:// entre los argumentos con que Windows abrió la app. */
export function enlaceEnArgumentos(argv: readonly string[]): string | null {
  const a = argv.find((x) => typeof x === 'string' && x.toLowerCase().startsWith(`${ESQUEMA}://`))
  return a ? a.slice(0, 8000) : null
}

/** Lee documentor://auth#access_token=…&refresh_token=…&type=recovery (o #error=…). */
export function leerEnlaceAuth(url: string, ahora = Date.now()): EnlaceAuth | null {
  let u: URL
  try { u = new URL(url) } catch { return null }
  if (u.protocol !== `${ESQUEMA}:` || u.hostname !== 'auth') return null
  const datos = new URLSearchParams(u.hash.replace(/^#/, ''))
  for (const [k, v] of new URLSearchParams(u.search)) if (!datos.has(k)) datos.set(k, v)
  const error = datos.get('error_code') || datos.get('error')
  if (error) {
    return { ok: false, codigo: error, descripcion: (datos.get('error_description') ?? '').replace(/\+/g, ' ').slice(0, 300) }
  }
  const accessToken = datos.get('access_token') ?? ''
  const refreshToken = datos.get('refresh_token') ?? ''
  if (!accessToken || !refreshToken) return null
  const expiresAt = Number(datos.get('expires_at'))
  const expiresIn = Number(datos.get('expires_in'))
  const expiraEn = Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt * 1000 : ahora + (Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : 3600) * 1000
  return { ok: true, tipo: datos.get('type') ?? '', accessToken, refreshToken, expiraEn }
}
