/**
 * Almacén local de cuadernos: ~/.documentor/cuadernos/<id>.json + indice.json.
 * Mismo formato y misma carpeta que AlmacenLocalJson de la v1.2, con escritura atómica
 * (archivo temporal + renombrado) para no dañar un cuaderno si se corta la luz.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Cuaderno, ResumenCuaderno } from '@shared/tipos'
import {
  crearCuaderno, cuadernoContiene, cuadernoDesdeJson, esIdValido, normalizarTitulo, resumenDe
} from '@shared/material'
import { carpetaCuadernos } from './configuracion'

const INDICE = 'indice.json'

let cola: Promise<unknown> = Promise.resolve()
/** Serializa las escrituras para que dos guardados no se pisen. */
function enCola<T>(tarea: () => Promise<T>): Promise<T> {
  const siguiente = cola.then(tarea, tarea)
  cola = siguiente.catch(() => undefined)
  return siguiente
}

function archivoDe(id: string): string {
  if (!esIdValido(id)) throw new Error(`Identificador de cuaderno inválido: ${id}`)
  return join(carpetaCuadernos(), `${id}.json`)
}

/**
 * En Windows, rename() falla con EPERM/EBUSY/EACCES si en ese instante otro proceso tiene abierto el
 * destino (una lectura de la lista de cuadernos, el antivirus o el indexador). Se reintenta unas
 * veces con espera creciente, como hace graceful-fs; solo se rinde si el bloqueo dura más de ~2 s.
 */
export async function renombrarConReintentos(origen: string, destino: string, renombrarFn = rename): Promise<void> {
  for (let intento = 0; ; intento++) {
    try {
      await renombrarFn(origen, destino)
      return
    } catch (e) {
      const codigo = (e as NodeJS.ErrnoException).code
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(codigo ?? '') || intento >= 12) throw e
      await new Promise((ok) => setTimeout(ok, Math.min(400, 15 * 2 ** intento)))
    }
  }
}

async function escribirAtomico(destino: string, contenido: string): Promise<void> {
  mkdirSync(carpetaCuadernos(), { recursive: true })
  const tmp = `${destino}.tmp`
  await writeFile(tmp, contenido, 'utf8')
  await renombrarConReintentos(tmp, destino)
}

export async function cargar(id: string): Promise<Cuaderno> {
  const ruta = archivoDe(id)
  if (!existsSync(ruta)) throw new Error('No se encontró el cuaderno.')
  let json: unknown
  try {
    json = JSON.parse(await readFile(ruta, 'utf8'))
  } catch (e) {
    throw new Error(`El archivo del cuaderno ${id} está dañado y no se pudo abrir.`)
  }
  const c = cuadernoDesdeJson(json)
  if (c.id !== id) throw new Error(`El archivo del cuaderno ${id} tiene los datos de otro cuaderno.`)
  return c
}

export async function listar(): Promise<ResumenCuaderno[]> {
  if (!existsSync(carpetaCuadernos())) return []
  const nombres = await readdir(carpetaCuadernos())
  const lista: ResumenCuaderno[] = []
  for (const nombre of nombres) {
    if (!nombre.endsWith('.json') || nombre === INDICE) continue
    const id = nombre.slice(0, -5)
    if (!esIdValido(id)) continue
    try {
      lista.push(resumenDe(await cargar(id)))
    } catch {
      // archivo dañado: se deja en disco para no perderlo, pero no se lista
    }
  }
  return lista.sort((a, b) => b.actualizadoEn.localeCompare(a.actualizadoEn))
}

async function escribirIndice(lista: ResumenCuaderno[]): Promise<void> {
  const indice = {
    version: 1,
    cuadernos: lista.map((r) => ({
      id: r.id, titulo: r.titulo, actualizadoEn: r.actualizadoEn, resumenFuentes: r.resumenFuentes,
      flashcards: r.flashcards, preguntas: r.preguntas
    }))
  }
  await escribirAtomico(join(carpetaCuadernos(), INDICE), JSON.stringify(indice, null, 2))
}

/**
 * conservarFecha: al restaurar desde la nube se guarda la fecha del respaldo (no la de hoy) para que la
 * resolución de conflictos por actualizado_en no confunda una copia restaurada con un cambio nuevo.
 */
export function guardar(c: Cuaderno, opciones: { conservarFecha?: boolean } = {}): Promise<Cuaderno> {
  return enCola(async () => {
    const limpio = cuadernoDesdeJson(c)   // valida y normaliza lo que llega de la interfaz
    if (!opciones.conservarFecha) limpio.actualizadoEn = new Date().toISOString()
    await escribirAtomico(archivoDe(limpio.id), JSON.stringify(limpio, null, 2))
    await escribirIndice(await listar())
    return limpio
  })
}

/** v2.2: ¿ya hay un cuaderno con este id en la carpeta? (para importar sin pisarlo). */
export function existe(id: string): boolean {
  return esIdValido(id) && existsSync(archivoDe(id))
}

export const nuevoId = (): string => randomUUID()

export async function crear(titulo: string): Promise<Cuaderno> {
  const c = crearCuaderno(titulo, randomUUID())
  return guardar(c)
}

export function renombrar(id: string, titulo: string): Promise<Cuaderno> {
  return cargar(id).then((c) => guardar({ ...c, titulo: normalizarTitulo(titulo) }))
}

export function eliminar(id: string): Promise<void> {
  return enCola(async () => {
    await rm(archivoDe(id), { force: true })
    await escribirIndice(await listar())
  })
}

export async function buscar(consulta: string): Promise<ResumenCuaderno[]> {
  const todos = await listar()
  const q = consulta.trim()
  if (!q) return todos
  const encontrados: ResumenCuaderno[] = []
  for (const r of todos) {
    try {
      if (cuadernoContiene(await cargar(r.id), q)) encontrados.push(r)
    } catch {
      // dañado: no aparece en la búsqueda
    }
  }
  return encontrados
}
