/**
 * Catálogo de modelos GRATUITOS de OpenRouter para Configuración > IA (v2.1).
 * - Fuente: GET https://openrouter.ai/api/v1/models (público, no necesita API key).
 * - Solo se aceptan ids que terminan en «:free» y con precio 0 en prompt y completion
 *   (regla del proyecto: nunca modelos de pago).
 * - Se guarda en caché local 24 h; sin Internet se usa la última copia.
 */
import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { CatalogoModelos, ModeloCatalogo } from '@shared/tipos'
import { URL_OPENROUTER } from '../configuracion'
import { clasificarErrorRed, pedir } from '../red'

export const VIGENCIA_CACHE_MS = 24 * 60 * 60 * 1000
const MAXIMO_MODELOS = 120

const esCero = (v: unknown) => v !== undefined && v !== null && v !== '' && Number(v) === 0

/** Filtra y ordena la respuesta de /models. Pura: se prueba sin red. */
export function filtrarCatalogo(json: unknown): ModeloCatalogo[] {
  const datos: any[] = Array.isArray((json as any)?.data) ? (json as any).data : []
  const vistos = new Set<string>()
  const salida: ModeloCatalogo[] = []
  for (const m of datos) {
    const id = typeof m?.id === 'string' ? m.id.trim() : ''
    if (!id.endsWith(':free') || vistos.has(id)) continue
    if (!esCero(m?.pricing?.prompt) || !esCero(m?.pricing?.completion)) continue
    const salidas = m?.architecture?.output_modalities
    if (Array.isArray(salidas) && !salidas.includes('text')) continue
    if (/(safety|guard)/i.test(id)) continue
    vistos.add(id)
    salida.push({
      id,
      nombre: typeof m?.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 120) : id,
      contexto: typeof m?.context_length === 'number' && m.context_length > 0 ? m.context_length : 0
    })
  }
  return salida.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).slice(0, MAXIMO_MODELOS)
}

interface Cache { fecha: number; modelos: ModeloCatalogo[] }

const rutaCache = () => join(app.getPath('userData'), 'catalogo_modelos.json')

export function leerCache(ruta = rutaCache()): Cache | null {
  try {
    if (!existsSync(ruta)) return null
    const d = JSON.parse(readFileSync(ruta, 'utf8'))
    if (typeof d?.fecha !== 'number' || !Array.isArray(d?.modelos)) return null
    // Se vuelve a filtrar por si la caché se editó a mano: nunca entra un modelo de pago.
    const modelos = (d.modelos as any[]).filter((m) => typeof m?.id === 'string' && m.id.endsWith(':free'))
      .map((m) => ({ id: m.id, nombre: String(m.nombre ?? m.id), contexto: Number(m.contexto) || 0 }))
    return { fecha: d.fecha, modelos }
  } catch {
    return null
  }
}

export function escribirCache(c: Cache, ruta = rutaCache()): void {
  try {
    writeFileSync(ruta, JSON.stringify({ version: 1, ...c }, null, 2), 'utf8')
  } catch { /* sin caché: se descarga la próxima vez */ }
}

export const cacheVigente = (c: Cache | null, ahora = Date.now()): boolean => !!c && ahora - c.fecha < VIGENCIA_CACHE_MS && c.modelos.length > 0

let enCurso: Promise<CatalogoModelos> | null = null

export function obtenerCatalogo(forzar = false): Promise<CatalogoModelos> {
  enCurso ??= cargar(forzar).finally(() => { enCurso = null })
  return enCurso
}

async function cargar(forzar: boolean): Promise<CatalogoModelos> {
  const cache = leerCache()
  if (!forzar && cacheVigente(cache)) return { modelos: cache!.modelos, fecha: cache!.fecha, origen: 'cache', aviso: null }
  try {
    const r = await pedir(`${URL_OPENROUTER}/models`, { method: 'GET', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`OpenRouter respondió ${r.status}`)
    const modelos = filtrarCatalogo(await r.json())
    if (!modelos.length) throw new Error('OpenRouter no devolvió modelos gratuitos')
    const nueva = { fecha: Date.now(), modelos }
    escribirCache(nueva)
    return { ...nueva, origen: 'red', aviso: null }
  } catch (e) {
    const { tipo } = clasificarErrorRed(e)
    const motivo = tipo === 'sin_conexion' ? 'sin conexión' : tipo === 'tiempo' ? 'OpenRouter no respondió a tiempo' : (e as Error).message
    if (cache?.modelos.length) {
      return { modelos: cache.modelos, fecha: cache.fecha, origen: 'cache', aviso: `No se pudo actualizar el catálogo (${motivo}); se muestra la copia guardada.` }
    }
    return { modelos: [], fecha: 0, origen: 'cache', aviso: `No se pudo descargar el catálogo (${motivo}). Se usará el modo automático.` }
  }
}
