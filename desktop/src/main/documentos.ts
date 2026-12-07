/**
 * Lectura de documentos (.txt y .pdf) y de PDF de contexto.
 * Porta LectorDocumentos y ArchivoContexto de la v1.2. Para PDF se usa pdf.js (vía unpdf),
 * que también lee los PDF con fuentes CID que el extractor propio de Java no podía.
 */
import { open, readFile, stat } from 'node:fs/promises'
import { basename, extname, resolve } from 'node:path'
import type { DocumentoFuente, EstadoContexto, InfoContexto, RangoPaginas, ReferenciaContexto } from '@shared/tipos'
import {
  MAXIMO_BYTES_CONTEXTO, MAXIMO_BYTES_DOCUMENTO, PALABRAS_ESTIMADAS_POR_50KB, contarPalabras, formatearTamano, rangoValido
} from '@shared/material'

/** Rutas que el usuario eligió en un diálogo o que ya estaban en un cuaderno guardado. */
const rutasPermitidas = new Set<string>()
export function permitirRuta(ruta: string): void {
  rutasPermitidas.add(resolve(ruta).toLowerCase())
}
export function rutaPermitida(ruta: string): boolean {
  return rutasPermitidas.has(resolve(ruta).toLowerCase())
}

function normalizar(texto: string): string {
  return texto.replace(/﻿/g, '').replace(/\r\n?/g, '\n').replace(/\u0000/g, ' ')
    .replace(/[ \t\v\f]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

function decodificarTexto(bytes: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    // Archivos guardados con el Bloc de notas antiguo suelen venir en ANSI (Windows-1252)
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Texto de un PDF por páginas (pdf.js vía unpdf). */
async function paginasDePdf(bytes: Uint8Array): Promise<string[]> {
  const { extractText, getDocumentProxy } = await import('unpdf')
  const pdf = await getDocumentProxy(new Uint8Array(bytes))
  const { text } = await extractText(pdf, { mergePages: false })
  return Array.isArray(text) ? text : [text]
}

/** v2.2: solo las páginas del rango (1-indexadas, inclusivas). Sin rango = todo el PDF. */
export function unirPaginas(paginas: string[], rango?: RangoPaginas | null): string {
  const r = rango ? rangoValido(rango, paginas.length) : null
  const elegidas = r ? paginas.slice(r.desde - 1, r.hasta) : paginas
  return elegidas.join('\n\n')
}

async function textoDePdf(bytes: Uint8Array, rango?: RangoPaginas | null): Promise<{ texto: string; total: number }> {
  const paginas = await paginasDePdf(bytes)
  return { texto: unirPaginas(paginas, rango), total: paginas.length }
}

/** v2.2: número de páginas de un PDF (sin extraer el texto). */
export async function contarPaginas(ruta: string): Promise<number> {
  if (!(await esPdf(ruta))) throw new Error(`«${basename(ruta)}» no es un PDF válido o está dañado.`)
  const { getDocumentProxy } = await import('unpdf')
  try {
    const pdf = await getDocumentProxy(new Uint8Array(await readFile(ruta)))
    return pdf.numPages
  } catch (e) {
    throw new Error(`No se pudo leer el PDF: ${(e as Error).message}`)
  }
}

async function esPdf(ruta: string): Promise<boolean> {
  const f = await open(ruta, 'r')
  try {
    const cabecera = Buffer.alloc(5)
    await f.read(cabecera, 0, 5, 0)
    return cabecera.toString('latin1') === '%PDF-'
  } finally {
    await f.close()
  }
}

export async function leerDocumento(ruta: string, rango?: RangoPaginas | null): Promise<DocumentoFuente> {
  const info = await stat(ruta).catch(() => null)
  if (!info?.isFile()) throw new Error('El archivo seleccionado no existe.')
  if (info.size > MAXIMO_BYTES_DOCUMENTO) throw new Error('El archivo supera el límite de 50 MB.')
  const ext = extname(ruta).slice(1).toLowerCase()
  const bytes = await readFile(ruta)
  let texto: string
  let total = 0
  if (ext === 'txt' || ext === 'md') texto = decodificarTexto(bytes)
  else if (ext === 'pdf') {
    if (!(await esPdf(ruta))) throw new Error(`«${basename(ruta)}» no es un PDF válido o está dañado.`)
    try {
      const r = await textoDePdf(bytes, rango)
      texto = r.texto
      total = r.total
    } catch (e) {
      throw new Error(`No se pudo leer el PDF: ${(e as Error).message}`)
    }
  } else throw new Error(`Formato no soportado: .${ext} (usa .txt, .md o .pdf).`)
  texto = normalizar(texto)
  const r = total ? rangoValido(rango, total) : null
  if (!texto) {
    throw new Error(r ? `Las páginas ${r.desde}–${r.hasta} no tienen texto legible.` : 'El documento no contiene texto legible (¿es un PDF escaneado?).')
  }
  const doc: DocumentoFuente = { nombre: basename(ruta), ruta, texto }
  if (total) doc.totalPaginas = total
  if (r) doc.paginas = r
  return doc
}

/** Páginas legibles de cada PDF de contexto (null si es escaneado, protegido o no se pudo leer). */
const cachePaginas = new Map<string, { firma: string; paginas: string[] | null }>()

async function paginasContexto(ruta: string): Promise<string[] | null> {
  const info = await stat(ruta).catch(() => null)
  if (!info?.isFile()) return null
  const firma = `${info.size}|${info.mtimeMs}`
  const enCache = cachePaginas.get(ruta)
  if (enCache?.firma === firma) return enCache.paginas
  let paginas: string[] | null
  try {
    paginas = await paginasDePdf(await readFile(ruta))
  } catch {
    paginas = null
  }
  cachePaginas.set(ruta, { firma, paginas })
  return paginas
}

/** Texto legible localmente de un PDF de contexto (solo su rango, si tiene); null si no hay texto. */
export async function textoLocalContexto(ref: ReferenciaContexto): Promise<string | null> {
  const paginas = await paginasContexto(ref.ruta)
  if (!paginas) return null
  return normalizar(unirPaginas(paginas, ref.paginas)) || null
}

export async function crearContexto(ruta: string): Promise<InfoContexto> {
  const nombre = basename(ruta)
  const info = await stat(ruta).catch(() => null)
  if (!info?.isFile()) throw new Error(`No se puede leer «${nombre}».`)
  if (extname(ruta).toLowerCase() !== '.pdf') throw new Error(`«${nombre}» no es un PDF. Como contexto solo se aceptan archivos .pdf.`)
  if (info.size > MAXIMO_BYTES_CONTEXTO) {
    throw new Error(`«${nombre}» pesa ${formatearTamano(info.size)}; el máximo por archivo es ${formatearTamano(MAXIMO_BYTES_CONTEXTO)}.`)
  }
  if (!(await esPdf(ruta))) throw new Error(`«${nombre}» no es un PDF válido o está dañado.`)
  permitirRuta(ruta)
  const ref: ReferenciaContexto = { nombre, ruta, tamanoBytes: info.size, modificadoEn: new Date(info.mtimeMs).toISOString() }
  return describirContexto(ref)
}

export async function describirContexto(ref: ReferenciaContexto): Promise<InfoContexto> {
  const info = await stat(ref.ruta).catch(() => null)
  let estado: EstadoContexto = 'disponible'
  if (!info?.isFile()) estado = 'no_encontrado'
  else if (info.size !== ref.tamanoBytes || Math.abs(info.mtimeMs - Date.parse(ref.modificadoEn)) > 2000) estado = 'modificado'
  const paginas = estado === 'no_encontrado' ? null : await paginasContexto(ref.ruta)
  const texto = paginas ? normalizar(unirPaginas(paginas, ref.paginas)) || null : null
  const legibles = texto ? contarPalabras(texto) : null
  let estimadas = legibles ?? Math.max(PALABRAS_ESTIMADAS_POR_50KB, Math.floor(ref.tamanoBytes / (50 * 1024)) * PALABRAS_ESTIMADAS_POR_50KB)
  // PDF escaneado con rango: se estima la parte proporcional de páginas
  if (legibles === null && ref.paginas && paginas?.length) {
    estimadas = Math.max(PALABRAS_ESTIMADAS_POR_50KB, Math.round(estimadas * (ref.paginas.hasta - ref.paginas.desde + 1) / paginas.length))
  }
  return { ...ref, estado, palabrasLegibles: legibles, palabrasEstimadas: estimadas, totalPaginas: paginas ? paginas.length : null }
}

/** Lee los bytes de un PDF de contexto solo si su ruta fue autorizada. */
export async function leerBytesContexto(ref: ReferenciaContexto): Promise<Buffer> {
  if (!rutaPermitida(ref.ruta)) throw new Error(`El PDF «${ref.nombre}» no fue autorizado en esta sesión.`)
  return readFile(ref.ruta)
}
