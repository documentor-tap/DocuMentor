/**
 * Carpeta de cuadernos (Configuración > Almacenamiento, v2.1): información, integridad del índice y
 * cambio de carpeta con migración (copia verificada) o empezando en limpio.
 *
 * La carpeta por omisión (~/.documentor/cuadernos) es la que comparte con la v1.2 (Java): si se elige
 * otra, la v1.2 deja de ver esos cuadernos. La interfaz lo advierte antes de confirmar.
 */
import { constants } from 'node:fs'
import { access, copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { InfoAlmacen, ModoCambioCarpeta, ResultadoCambioCarpeta } from '@shared/tipos'
import { cuadernoDesdeJson, esIdValido } from '@shared/material'
import { carpetaCuadernos, carpetaCuadernosPredeterminada, establecerCarpetaCuadernos } from './configuracion'
import { registrarEvento } from './sistema'

const INDICE = 'indice.json'

const mismaRuta = (a: string, b: string): boolean => resolve(a).toLowerCase() === resolve(b).toLowerCase()

/** Revisa una carpeta de cuadernos: cuántos hay, cuánto pesan y si el índice coincide con los archivos. */
export async function inspeccionar(carpeta: string): Promise<Omit<InfoAlmacen, 'predeterminada' | 'carpetaPredeterminada'>> {
  let nombres: string[] = []
  try {
    nombres = await readdir(carpeta)
  } catch {
    return { carpeta, cuadernos: 0, bytes: 0, indiceOk: true, danados: 0, detalleIndice: 'La carpeta aún no existe; se crea al guardar el primer cuaderno.' }
  }
  let bytes = 0
  let danados = 0
  const ids = new Set<string>()
  for (const n of nombres) {
    if (!n.endsWith('.json')) continue
    const ruta = join(carpeta, n)
    const info = await stat(ruta).catch(() => null)
    if (!info?.isFile()) continue
    bytes += info.size
    if (n === INDICE) continue
    const id = n.slice(0, -5)
    if (!esIdValido(id)) continue
    try {
      const c = cuadernoDesdeJson(JSON.parse(await readFile(ruta, 'utf8')))
      if (c.id === id) ids.add(id)
      else danados++
    } catch {
      danados++
    }
  }
  let indiceOk = true
  let detalleIndice = 'El índice coincide con los cuadernos.'
  if (!nombres.includes(INDICE)) {
    indiceOk = ids.size === 0
    detalleIndice = ids.size ? 'Falta la lista de cuadernos; se vuelve a crear al guardar cualquier cuaderno.' : 'Sin cuadernos todavía.'
  } else {
    try {
      const indice = JSON.parse(await readFile(join(carpeta, INDICE), 'utf8'))
      const enIndice = new Set<string>((Array.isArray(indice?.cuadernos) ? indice.cuadernos : []).map((x: any) => String(x?.id)))
      const faltan = [...ids].filter((id) => !enIndice.has(id)).length
      const sobran = [...enIndice].filter((id) => !ids.has(id)).length
      if (faltan || sobran) {
        indiceOk = false
        detalleIndice = `El índice no coincide (${faltan} sin registrar, ${sobran} que ya no existen); se corrige al guardar un cuaderno.`
      }
    } catch {
      indiceOk = false
      detalleIndice = 'La lista de cuadernos está dañada; se vuelve a crear al guardar cualquier cuaderno.'
    }
  }
  if (danados) detalleIndice += ` ${danados} archivo${danados === 1 ? '' : 's'} dañado${danados === 1 ? '' : 's'} (no se listan, pero se conservan).`
  return { carpeta, cuadernos: ids.size, bytes, indiceOk: indiceOk && !danados, danados, detalleIndice }
}

export async function info(): Promise<InfoAlmacen> {
  const actual = carpetaCuadernos()
  const pred = carpetaCuadernosPredeterminada()
  return { ...(await inspeccionar(actual)), predeterminada: mismaRuta(actual, pred), carpetaPredeterminada: pred }
}

/**
 * Copia los cuadernos de `origen` a `destino` y verifica cada copia leyéndola de nuevo.
 * Si en el destino ya existe un cuaderno con el mismo id, se queda el más reciente (actualizadoEn).
 * Nunca borra nada del origen.
 */
export async function migrarCuadernos(origen: string, destino: string): Promise<{ copiados: number; omitidos: number }> {
  await mkdir(destino, { recursive: true })
  let nombres: string[] = []
  try { nombres = await readdir(origen) } catch { return { copiados: 0, omitidos: 0 } }
  let copiados = 0
  let omitidos = 0
  for (const n of nombres) {
    if (!n.endsWith('.json') || n === INDICE || !esIdValido(n.slice(0, -5))) continue
    const desde = join(origen, n)
    const hacia = join(destino, n)
    let original
    try {
      original = cuadernoDesdeJson(JSON.parse(await readFile(desde, 'utf8')))
    } catch {
      omitidos++   // dañado: se deja en la carpeta anterior
      continue
    }
    try {
      const existente = cuadernoDesdeJson(JSON.parse(await readFile(hacia, 'utf8')))
      if (existente.actualizadoEn >= original.actualizadoEn) { omitidos++; continue }
    } catch { /* no existe o está dañado: se copia */ }
    const tmp = `${hacia}.tmp`
    await copyFile(desde, tmp)
    const copia = cuadernoDesdeJson(JSON.parse(await readFile(tmp, 'utf8')))
    if (copia.id !== original.id || copia.actualizadoEn !== original.actualizadoEn) {
      await rm(tmp, { force: true })
      throw new Error(`La copia de «${original.titulo}» no coincide con el original; no se cambió la carpeta.`)
    }
    await rm(hacia, { force: true })
    await copyFile(tmp, hacia)
    await rm(tmp, { force: true })
    copiados++
  }
  // El índice del destino se regenera con el primer guardado; se borra el anterior para no dejarlo desfasado.
  await rm(join(destino, INDICE), { force: true })
  return { copiados, omitidos }
}

async function comprobarEscritura(carpeta: string): Promise<void> {
  await mkdir(carpeta, { recursive: true })
  await access(carpeta, constants.W_OK)
  const prueba = join(carpeta, `.documentor-prueba-${process.pid}`)
  await writeFile(prueba, 'ok')
  await rm(prueba, { force: true })
}

/** Cambia la carpeta de cuadernos. `nueva` null = volver a la carpeta por omisión. */
export async function cambiarCarpeta(nueva: string | null, modo: ModoCambioCarpeta): Promise<ResultadoCambioCarpeta> {
  const actual = carpetaCuadernos()
  const destino = nueva ? resolve(nueva) : carpetaCuadernosPredeterminada()
  if (mismaRuta(actual, destino)) throw new Error('Esa ya es la carpeta de cuadernos actual.')
  if (resolve(destino).toLowerCase().startsWith(resolve(actual).toLowerCase() + '\\') ||
      resolve(destino).toLowerCase().startsWith(resolve(actual).toLowerCase() + '/')) {
    throw new Error('La nueva carpeta no puede estar dentro de la carpeta actual de cuadernos.')
  }
  try {
    await comprobarEscritura(destino)
  } catch (e) {
    throw new Error(`No se puede escribir en esa carpeta: ${(e as Error).message}`)
  }
  let r = { copiados: 0, omitidos: 0 }
  if (modo === 'migrar') r = await migrarCuadernos(actual, destino)
  establecerCarpetaCuadernos(mismaRuta(destino, carpetaCuadernosPredeterminada()) ? null : destino)
  registrarEvento('almacen', 'ok', modo === 'migrar'
    ? `Carpeta de cuadernos cambiada; ${r.copiados} copiado${r.copiados === 1 ? '' : 's'}.`
    : 'Carpeta de cuadernos cambiada (empezando en limpio).')
  return { info: await info(), ...r }
}
