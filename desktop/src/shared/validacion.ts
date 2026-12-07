/**
 * Validación de archivos que llegan al modal «Agregar fuentes» (arrastrados desde el Explorador o
 * elegidos en el diálogo). La interfaz la usa para avisar al instante y el proceso principal la repite
 * antes de leer el archivo. Sin dependencias de Node ni del DOM.
 */
import type { DestinoFuente } from './tipos'
import { formatearTamano, MAXIMO_BYTES_CONTEXTO, MAXIMO_BYTES_DOCUMENTO, MAXIMO_BYTES_TOTAL, MAXIMO_CONTEXTOS } from './material'

export const EXTENSIONES_PRINCIPAL = ['txt', 'pdf', 'md'] as const
export const EXTENSIONES_CONTEXTO = ['pdf'] as const

export interface ArchivoPropuesto {
  nombre: string
  bytes: number
}

export interface EstadoFuentes {
  /** PDF de contexto que ya tiene el cuaderno. */
  contextos: number
  /** Bytes que ya suman esos PDF. */
  bytesContexto: number
}

export interface RevisionArchivo {
  nombre: string
  ok: boolean
  motivo: string | null
}

export const extensionDe = (nombre: string): string => (/\.([^.\\/]+)$/.exec(nombre)?.[1] ?? '').toLowerCase()

export function validarArchivo(a: ArchivoPropuesto, destino: DestinoFuente): RevisionArchivo {
  const ext = extensionDe(a.nombre)
  const permitidas: readonly string[] = destino === 'principal' ? EXTENSIONES_PRINCIPAL : EXTENSIONES_CONTEXTO
  if (!permitidas.includes(ext)) {
    const lista = permitidas.map((e) => `.${e}`).join(', ')
    return { nombre: a.nombre, ok: false, motivo: destino === 'principal'
      ? `Formato no soportado${ext ? ` (.${ext})` : ''}: usa ${lista}.`
      : 'Como contexto solo se aceptan archivos .pdf.' }
  }
  if (!Number.isFinite(a.bytes) || a.bytes <= 0) return { nombre: a.nombre, ok: false, motivo: 'El archivo está vacío.' }
  const limite = destino === 'principal' ? MAXIMO_BYTES_DOCUMENTO : MAXIMO_BYTES_CONTEXTO
  if (a.bytes > limite) {
    return { nombre: a.nombre, ok: false, motivo: `Pesa ${formatearTamano(a.bytes)}; el máximo es ${formatearTamano(limite)}.` }
  }
  return { nombre: a.nombre, ok: true, motivo: null }
}

/**
 * Revisa una tanda de archivos para un destino. Para la fuente principal solo cuenta el primero
 * válido; para el contexto respeta los 5 PDF y los 20 MB en total del cuaderno.
 */
export function revisarTanda(archivos: ArchivoPropuesto[], destino: DestinoFuente, estado: EstadoFuentes): RevisionArchivo[] {
  const salida: RevisionArchivo[] = []
  let aceptados = 0
  let bytes = estado.bytesContexto
  for (const a of archivos) {
    const r = validarArchivo(a, destino)
    if (!r.ok) { salida.push(r); continue }
    if (destino === 'principal') {
      if (aceptados >= 1) { salida.push({ nombre: a.nombre, ok: false, motivo: 'Solo hay una fuente principal por cuaderno; se usó el primer archivo.' }); continue }
    } else {
      if (estado.contextos + aceptados >= MAXIMO_CONTEXTOS) {
        salida.push({ nombre: a.nombre, ok: false, motivo: `Ya hay ${MAXIMO_CONTEXTOS} PDF de contexto (el máximo).` }); continue
      }
      if (bytes + a.bytes > MAXIMO_BYTES_TOTAL) {
        salida.push({ nombre: a.nombre, ok: false, motivo: `Se superarían los ${formatearTamano(MAXIMO_BYTES_TOTAL)} en total.` }); continue
      }
      bytes += a.bytes
    }
    aceptados++
    salida.push(r)
  }
  return salida
}
