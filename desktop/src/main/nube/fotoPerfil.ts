/**
 * Foto de perfil (v2.3). Opcional: no se pide al crear la cuenta; el usuario la agrega o quita desde Perfil.
 * - La interfaz la recorta a un cuadrado pequeño (JPEG de unos 10 KB) antes de enviarla.
 * - Se guarda en este equipo (userData/fotos_perfil.json, por id de usuario) para verse sin Internet, y en la
 *   columna public.perfiles.avatar_url de Supabase (RLS: cada quien solo edita su fila) para verse en otros equipos.
 * - No se guarda en user_metadata de Auth: iría dentro de cada token y los haría crecer.
 */
import { app } from 'electron'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Tamaño máximo aceptado del data URL (la interfaz envía unos 10–20 KB). */
export const MAXIMO_FOTO = 150_000
const FORMATO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/

/** Devuelve la foto si es un data URL de imagen válido y pequeño; null si es null; lanza error si no sirve. */
export function validarFoto(foto: unknown): string | null {
  if (foto === null) return null
  if (typeof foto !== 'string' || !FORMATO.test(foto)) throw new Error('La foto debe ser una imagen JPG, PNG o WebP.')
  if (foto.length > MAXIMO_FOTO) throw new Error('La foto es demasiado grande; elige otra imagen.')
  return foto
}

/** Acepta solo fotos que la app sabe mostrar (data URL propio o https). */
export function fotoMostrable(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor) return null
  if (FORMATO.test(valor) && valor.length <= MAXIMO_FOTO) return valor
  return /^https:\/\/[^\s"'<>]+$/.test(valor) ? valor : null
}

const ruta = () => join(app.getPath('userData'), 'fotos_perfil.json')
let cache: Record<string, string | null> | null = null

function leer(): Record<string, string | null> {
  if (cache) return cache
  try {
    const datos = existsSync(ruta()) ? JSON.parse(readFileSync(ruta(), 'utf8')) : {}
    cache = datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : {}
  } catch {
    cache = {}
  }
  return cache!
}

/** Foto guardada en este equipo: string, null si el usuario la quitó, undefined si aún no se sabe. */
export function fotoLocal(userId: string): string | null | undefined {
  const datos = leer()
  if (!(userId in datos)) return undefined
  return fotoMostrable(datos[userId])
}

export function guardarFotoLocal(userId: string, foto: string | null): void {
  const datos = { ...leer(), [userId]: foto }
  cache = datos
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(ruta(), JSON.stringify(datos), 'utf8')
  } catch {
    // sin permiso de escritura: la foto dura mientras la app esté abierta
  }
}

/** Solo para pruebas. */
export function _reiniciarFotos(): void {
  cache = null
}
