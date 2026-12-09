/**
 * Distribución modular de la ventana. Kárdex, Fuentes, Estudio y Asistente se acomodan arrastrando su cabecera.
 * - v2.1: solo en fila (un panel junto a otro).
 * - v2.3: en columnas; cada columna puede tener varios paneles apilados (uno arriba de otro).
 * La distribución se guarda como lista de columnas, cada una con sus paneles de arriba abajo:
 *   [['kardex', 'asistente'], ['estudio'], ['fuentes']]     ← la original (v2.3): Asistente debajo del Kárdex
 *   [['kardex'], ['fuentes'], ['estudio'], ['asistente']]   ← la de la v2.1 / v2.2, todos en fila
 * Una lista plana de la v2.1 (['kardex', 'fuentes', …]) se lee como un panel por columna.
 * Funciones puras: las usan la interfaz, la configuración, la sincronización y las pruebas.
 */
import type { ModuloId } from './tipos'

export const MODULOS: readonly ModuloId[] = ['kardex', 'fuentes', 'estudio', 'asistente']
export const LAYOUT_ORIGINAL: readonly ModuloId[] = MODULOS

export type Distribucion = ModuloId[][]
/** Dónde se suelta un panel respecto a otro. */
export type Lado = 'izquierda' | 'derecha' | 'arriba' | 'abajo'

/** Diseño base al abrir un cuaderno: Kárdex con el Asistente debajo, Estudio al centro y Fuentes a la derecha. */
export const DISTRIBUCION_ORIGINAL: readonly (readonly ModuloId[])[] = [['kardex', 'asistente'], ['estudio'], ['fuentes']]

export const NOMBRE_MODULO: Record<ModuloId, string> = { kardex: 'Kárdex', fuentes: 'Fuentes', estudio: 'Estudio', asistente: 'Asistente' }

const esModulo = (v: unknown): v is ModuloId => MODULOS.includes(v as ModuloId)

/**
 * Acepta cualquier valor guardado (config local, Supabase, v2.1 o v2.3) y devuelve una distribución válida y completa:
 * cada panel aparece una sola vez, no hay columnas vacías y un panel que falte se agrega como columna al final.
 */
export function normalizarDistribucion(valor: unknown): Distribucion {
  if (valor === undefined || valor === null) return DISTRIBUCION_ORIGINAL.map((c) => [...c])
  const lista = Array.isArray(valor) ? valor : []
  const vistos = new Set<ModuloId>()
  const columnas: Distribucion = []
  for (const c of lista) {
    const col: ModuloId[] = []
    for (const m of Array.isArray(c) ? c : [c]) {
      if (esModulo(m) && !vistos.has(m)) { vistos.add(m); col.push(m) }
    }
    if (col.length) columnas.push(col)
  }
  for (const m of MODULOS) if (!vistos.has(m)) columnas.push([m])
  return columnas
}

/** Los paneles en orden de lectura (columna por columna, de arriba abajo). */
export function aplanar(d: readonly (readonly ModuloId[])[]): ModuloId[] {
  return d.flat()
}

/** v2.1 · orden en fila. Se conserva para leer datos viejos y para las pruebas. */
export function normalizarLayout(valor: unknown): ModuloId[] {
  return aplanar(normalizarDistribucion(valor))
}

export function iguales(a: unknown, b: unknown): boolean {
  return JSON.stringify(normalizarDistribucion(a)) === JSON.stringify(normalizarDistribucion(b))
}

export function esLayoutOriginal(valor: unknown): boolean {
  return iguales(valor, DISTRIBUCION_ORIGINAL)
}

/** Dónde está un panel: número de columna y de fila dentro de ella. */
export function ubicar(d: readonly (readonly ModuloId[])[], id: ModuloId): { col: number; fila: number } {
  for (let col = 0; col < d.length; col++) {
    const fila = d[col]!.indexOf(id)
    if (fila >= 0) return { col, fila }
  }
  return { col: -1, fila: -1 }
}

/**
 * Coloca `origen` junto a `destino`: a su izquierda o derecha (en una columna nueva) o arriba / abajo (en la misma
 * columna, apilado). Si origen y destino son el mismo, no cambia nada.
 */
export function colocarModulo(valor: unknown, origen: ModuloId, destino: ModuloId, lado: Lado): Distribucion {
  const base = normalizarDistribucion(valor)
  if (origen === destino) return base
  const sin = base.map((c) => c.filter((m) => m !== origen)).filter((c) => c.length)
  const { col, fila } = ubicar(sin, destino)
  if (lado === 'izquierda' || lado === 'derecha') sin.splice(lado === 'izquierda' ? col : col + 1, 0, [origen])
  else sin[col]!.splice(lado === 'arriba' ? fila : fila + 1, 0, origen)
  return sin
}

/** v2.1 · mover en fila (antes / después). Equivale a colocar a la izquierda / derecha. */
export function moverModulo(orden: unknown, origen: ModuloId, destino: ModuloId, lado: 'antes' | 'despues'): ModuloId[] {
  return aplanar(colocarModulo(normalizarLayout(orden).map((m) => [m]), origen, destino, lado === 'antes' ? 'izquierda' : 'derecha'))
}

/**
 * Mover con el teclado (asa enfocada + flechas):
 * - ← / →: el panel pasa al otro lado de la columna vecina; si estaba apilado, sale a su propia columna junto a la suya.
 * - ↑ / ↓: si está apilado, sube o baja dentro de su columna; si está solo, se apila arriba o abajo de la columna
 *   vecina (la de la izquierda, o la de la derecha si es la primera).
 */
export function moverConTeclado(valor: unknown, id: ModuloId, flecha: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'): Distribucion {
  const d = normalizarDistribucion(valor)
  const { col, fila } = ubicar(d, id)
  const columna = d[col]!
  if (flecha === 'ArrowLeft' || flecha === 'ArrowRight') {
    const izquierda = flecha === 'ArrowLeft'
    if (columna.length > 1) return colocarModulo(d, id, columna.find((m) => m !== id)!, izquierda ? 'izquierda' : 'derecha')
    const vecina = d[izquierda ? col - 1 : col + 1]
    return vecina ? colocarModulo(d, id, vecina[0]!, izquierda ? 'izquierda' : 'derecha') : d
  }
  const arriba = flecha === 'ArrowUp'
  if (columna.length > 1) {
    const otra = columna[arriba ? fila - 1 : fila + 1]
    return otra ? colocarModulo(d, id, otra, arriba ? 'arriba' : 'abajo') : d
  }
  const vecina = d[col - 1] ?? d[col + 1]
  if (!vecina) return d
  return colocarModulo(d, id, arriba ? vecina[0]! : vecina[vecina.length - 1]!, arriba ? 'arriba' : 'abajo')
}

/** Posición CSS (order) de cada panel, para cuando la ventana se muestra en una sola fila. */
export function ordenCss(valor: unknown): Record<ModuloId, number> {
  const n = normalizarLayout(valor)
  return { kardex: n.indexOf('kardex'), fuentes: n.indexOf('fuentes'), estudio: n.indexOf('estudio'), asistente: n.indexOf('asistente') }
}

export interface Celda { columna: number; fila: number; filas: number }

/** Clave de una columna para recordar su ancho y sus alturas: sus paneles visibles, p. ej. «kardex+asistente». */
export const claveColumna = (col: readonly ModuloId[]): string => col.join('+')

/** Reparte la altura de una pila: las proporciones guardadas si sirven (mismo número, positivas), si no partes iguales. */
export function proporciones(guardadas: readonly number[] | undefined, n: number): number[] {
  if (guardadas && guardadas.length === n && guardadas.every((f) => Number.isFinite(f) && f > 0)) {
    const total = guardadas.reduce((a, b) => a + b, 0)
    return guardadas.map((f) => f / total)
  }
  return Array.from({ length: n }, () => 1 / n)
}

/**
 * Cuadrícula CSS para los paneles visibles: columnas sin vacías y, en cada una, sus paneles apilados con la
 * proporción de altura elegida (por omisión, iguales). Las filas de la cuadrícula son todos los cortes de todas las
 * columnas: un panel abarca las filas entre su corte de arriba y el de abajo. `pistas` es la altura relativa de
 * cada fila (para «fr» en CSS). Columna, fila y filas empiezan en 1, como en CSS.
 */
export function cuadricula(valor: unknown, visibles: readonly ModuloId[], alturas: Record<string, readonly number[]> = {}): {
  columnas: Distribucion; filas: number; pistas: number[]; celdas: Partial<Record<ModuloId, Celda>>
} {
  const columnas = normalizarDistribucion(valor).map((c) => c.filter((m) => visibles.includes(m))).filter((c) => c.length)
  const redondear = (x: number) => Math.round(x * 10000) / 10000
  const cortesDe = columnas.map((c) => {
    const f = proporciones(alturas[claveColumna(c)], c.length)
    let acc = 0
    return [0, ...f.map((x) => redondear((acc += x)))].map((x, i, a) => (i === a.length - 1 ? 1 : x))
  })
  const cortes = [...new Set(cortesDe.flat())].sort((a, b) => a - b)
  const celdas: Partial<Record<ModuloId, Celda>> = {}
  columnas.forEach((c, i) => {
    c.forEach((m, j) => {
      const desde = cortes.indexOf(cortesDe[i]![j]!), hasta = cortes.indexOf(cortesDe[i]![j + 1]!)
      celdas[m] = { columna: i + 1, fila: desde + 1, filas: hasta - desde }
    })
  })
  const pistas = cortes.slice(1).map((x, i) => redondear(x - cortes[i]!))
  return { columnas, filas: pistas.length, pistas, celdas }
}
