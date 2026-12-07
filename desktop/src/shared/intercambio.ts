/**
 * v2.2 · Exportar e importar un cuaderno completo como archivo portable «.documentor.json».
 * El archivo envuelve el mismo JSON de cuaderno que usan la v1.2 y la v2.x, con una cabecera
 * para reconocerlo. También se acepta un cuaderno «crudo» (el <id>.json de la carpeta de cuadernos).
 */
import type { Cuaderno } from './tipos'
import { cuadernoDesdeJson, normalizarTitulo } from './material'

export const FORMATO_EXPORTACION = 'documentor-cuaderno'
export const VERSION_EXPORTACION = 1
export const EXTENSION_EXPORTACION = '.documentor.json'
/** Tope de tamaño al importar (el texto de un documento grande más el material cabe de sobra). */
export const MAXIMO_BYTES_IMPORTACION = 60 * 1024 * 1024

export interface ArchivoCuaderno {
  formato: typeof FORMATO_EXPORTACION
  version: typeof VERSION_EXPORTACION
  app: string
  exportadoEn: string
  cuaderno: Cuaderno
}

export function empaquetarCuaderno(c: Cuaderno, versionApp: string, fecha = new Date()): ArchivoCuaderno {
  return { formato: FORMATO_EXPORTACION, version: VERSION_EXPORTACION, app: `DocuMentor ${versionApp}`, exportadoEn: fecha.toISOString(), cuaderno: c }
}

/** Nombre de archivo sugerido: «Mi cuaderno.documentor.json». */
export function nombreExportacion(titulo: string): string {
  const base = titulo.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Cuaderno'
  return base + EXTENSION_EXPORTACION
}

export interface ResultadoImportacion {
  cuaderno: Cuaderno
  /** true si ya había un cuaderno con el mismo id y se le dio uno nuevo. */
  duplicado: boolean
  exportadoEn: string | null
}

/**
 * Valida el JSON leído y prepara el cuaderno para guardarlo en este equipo:
 * - si el id ya existe, se crea una copia con id nuevo y «(importado)» en el título;
 * - los intentos se marcan sin sincronizar para que se suban a la cuenta de este equipo;
 * - la fecha de actualización es la de la importación.
 */
export function prepararImportacion(json: unknown, existe: (id: string) => boolean, nuevoId: () => string,
  ahora = new Date()): ResultadoImportacion {
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('El archivo no es un cuaderno de DocuMentor.')
  const raiz = json as Record<string, unknown>
  let datos: unknown = raiz
  let exportadoEn: string | null = null
  if (raiz.formato !== undefined) {
    if (raiz.formato !== FORMATO_EXPORTACION) throw new Error('El archivo no es un cuaderno de DocuMentor.')
    if (typeof raiz.version === 'number' && raiz.version > VERSION_EXPORTACION) {
      throw new Error('El archivo se exportó con una versión más nueva de DocuMentor. Actualiza la app para importarlo.')
    }
    datos = raiz.cuaderno
    exportadoEn = typeof raiz.exportadoEn === 'string' ? raiz.exportadoEn : null
  } else if (typeof raiz.id !== 'string' || !('documento' in raiz || 'flashcards' in raiz || 'examen' in raiz)) {
    // Un JSON cualquiera (p. ej. package.json): no se intenta leer como cuaderno
    throw new Error('El archivo no es un cuaderno de DocuMentor.')
  }
  let c: Cuaderno
  try {
    c = cuadernoDesdeJson(datos)
  } catch (e) {
    throw new Error(`El archivo no contiene un cuaderno válido: ${(e as Error).message}`)
  }
  const duplicado = existe(c.id)
  if (duplicado) c = { ...c, id: nuevoId(), titulo: normalizarTitulo(`${c.titulo} (importado)`) }
  c = { ...c, actualizadoEn: ahora.toISOString(), intentos: c.intentos.map((i) => ({ ...i, sincronizado: false })) }
  return { cuaderno: c, duplicado, exportadoEn }
}
