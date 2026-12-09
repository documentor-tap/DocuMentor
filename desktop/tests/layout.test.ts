/** v2.3: paneles apilables (columnas con varios paneles), detección de lado, teclado y cuadrícula CSS. */
import { describe, expect, it, vi } from 'vitest'
import {
  aplanar, colocarModulo, cuadricula, DISTRIBUCION_ORIGINAL, esLayoutOriginal, moverConTeclado, normalizarDistribucion, proporciones
} from '../src/shared/layout'

vi.mock('electron', () => ({ app: { getPath: () => '', getAppPath: () => '', isReady: () => false }, safeStorage: { isEncryptionAvailable: () => false }, net: {} }))

const ORIGINAL = [['kardex'], ['fuentes'], ['estudio'], ['asistente']]

describe('Distribución en columnas', () => {
  it('lee datos de la v2.1 (lista plana) como un panel por columna', () => {
    expect(normalizarDistribucion(['estudio', 'kardex'])).toEqual([['estudio'], ['kardex'], ['fuentes'], ['asistente']])
    expect(esLayoutOriginal(['kardex', 'fuentes', 'estudio', 'asistente'])).toBe(false)
    expect(esLayoutOriginal(DISTRIBUCION_ORIGINAL)).toBe(true)
  })

  it('sin nada guardado usa el diseño base de la v2.3 (Asistente debajo del Kárdex)', () => {
    expect(normalizarDistribucion(undefined)).toEqual([['kardex', 'asistente'], ['estudio'], ['fuentes']])
    expect(esLayoutOriginal(undefined)).toBe(true)
    expect(esLayoutOriginal(null)).toBe(true)
  })

  it('limpia columnas: sin duplicados, sin basura, sin columnas vacías y con los faltantes al final', () => {
    expect(normalizarDistribucion([['kardex', 'fuentes', 'kardex'], [], ['x', 3], ['estudio']])).toEqual([['kardex', 'fuentes'], ['estudio'], ['asistente']])
    expect(normalizarDistribucion('basura')).toEqual(ORIGINAL)
    expect(esLayoutOriginal([['kardex', 'fuentes'], ['estudio'], ['asistente']])).toBe(false)
  })

  it('coloca a un lado (columna nueva) o arriba / abajo (apilado)', () => {
    expect(colocarModulo(ORIGINAL, 'fuentes', 'kardex', 'abajo')).toEqual([['kardex', 'fuentes'], ['estudio'], ['asistente']])
    expect(colocarModulo(ORIGINAL, 'fuentes', 'kardex', 'arriba')).toEqual([['fuentes', 'kardex'], ['estudio'], ['asistente']])
    expect(colocarModulo(ORIGINAL, 'asistente', 'estudio', 'abajo')).toEqual([['kardex'], ['fuentes'], ['estudio', 'asistente']])
    expect(colocarModulo(ORIGINAL, 'asistente', 'kardex', 'izquierda')).toEqual([['asistente'], ['kardex'], ['fuentes'], ['estudio']])
    expect(colocarModulo(ORIGINAL, 'kardex', 'estudio', 'derecha')).toEqual([['fuentes'], ['estudio'], ['kardex'], ['asistente']])
    expect(colocarModulo(ORIGINAL, 'estudio', 'estudio', 'arriba')).toEqual(ORIGINAL)
  })

  it('sacar un panel de una pila lo deja en su propia columna y no deja columnas vacías', () => {
    const pila = [['kardex', 'fuentes'], ['estudio'], ['asistente']]
    expect(colocarModulo(pila, 'fuentes', 'estudio', 'derecha')).toEqual([['kardex'], ['estudio'], ['fuentes'], ['asistente']])
    expect(colocarModulo(pila, 'kardex', 'fuentes', 'abajo')).toEqual([['fuentes', 'kardex'], ['estudio'], ['asistente']])
    expect(colocarModulo([['kardex'], ['fuentes', 'estudio', 'asistente']], 'kardex', 'estudio', 'abajo')).toEqual([['fuentes', 'estudio', 'kardex', 'asistente']])
    expect(aplanar(colocarModulo(pila, 'asistente', 'kardex', 'arriba'))).toEqual(['asistente', 'kardex', 'fuentes', 'estudio'])
  })
})

describe('Mover con el teclado', () => {
  it('← / → cambian de columna; si estaba apilado, sale a una columna propia', () => {
    expect(moverConTeclado(ORIGINAL, 'fuentes', 'ArrowLeft')).toEqual([['fuentes'], ['kardex'], ['estudio'], ['asistente']])
    expect(moverConTeclado(ORIGINAL, 'kardex', 'ArrowLeft')).toEqual(ORIGINAL)
    expect(moverConTeclado(ORIGINAL, 'asistente', 'ArrowRight')).toEqual(ORIGINAL)
    expect(moverConTeclado([['kardex', 'fuentes'], ['estudio'], ['asistente']], 'kardex', 'ArrowRight')).toEqual([['fuentes'], ['kardex'], ['estudio'], ['asistente']])
    expect(moverConTeclado([['kardex', 'fuentes'], ['estudio'], ['asistente']], 'fuentes', 'ArrowLeft')).toEqual([['fuentes'], ['kardex'], ['estudio'], ['asistente']])
  })

  it('↑ / ↓ apilan con la columna vecina o cambian de lugar dentro de la pila', () => {
    expect(moverConTeclado(ORIGINAL, 'fuentes', 'ArrowDown')).toEqual([['kardex', 'fuentes'], ['estudio'], ['asistente']])
    expect(moverConTeclado(ORIGINAL, 'fuentes', 'ArrowUp')).toEqual([['fuentes', 'kardex'], ['estudio'], ['asistente']])
    expect(moverConTeclado(ORIGINAL, 'kardex', 'ArrowDown')).toEqual([['fuentes', 'kardex'], ['estudio'], ['asistente']])
    expect(moverConTeclado([['kardex', 'fuentes'], ['estudio'], ['asistente']], 'fuentes', 'ArrowUp')).toEqual([['fuentes', 'kardex'], ['estudio'], ['asistente']])
    expect(moverConTeclado([['kardex', 'fuentes'], ['estudio'], ['asistente']], 'fuentes', 'ArrowDown')).toEqual([['kardex', 'fuentes'], ['estudio'], ['asistente']])
  })
})

describe('Alturas ajustables en las pilas', () => {
  it('usa las proporciones guardadas o, si no sirven, partes iguales', () => {
    expect(proporciones([3, 1], 2)).toEqual([0.75, 0.25])
    expect(proporciones([0.5], 2)).toEqual([0.5, 0.5])
    expect(proporciones([1, -1], 2)).toEqual([0.5, 0.5])
    expect(proporciones(undefined, 3).map((x) => x.toFixed(3))).toEqual(['0.333', '0.333', '0.333'])
  })

  it('las filas de la cuadrícula son los cortes de todas las columnas', () => {
    const c = cuadricula([['kardex', 'asistente'], ['estudio'], ['fuentes']], ['kardex', 'fuentes', 'estudio', 'asistente'], { 'kardex+asistente': [0.7, 0.3] })
    expect(c.pistas).toEqual([0.7, 0.3])
    expect(c.celdas.kardex).toEqual({ columna: 1, fila: 1, filas: 1 })
    expect(c.celdas.asistente).toEqual({ columna: 1, fila: 2, filas: 1 })
    expect(c.celdas.estudio).toEqual({ columna: 2, fila: 1, filas: 2 })
    // Dos pilas con cortes distintos: 3 filas (0–0.4, 0.4–0.6, 0.6–1)
    const dos = cuadricula([['kardex', 'asistente'], ['estudio'], ['fuentes', 'x' as never]], ['kardex', 'asistente', 'estudio', 'fuentes'], { 'kardex+asistente': [0.4, 0.6] })
    expect(dos.filas).toBe(2)
    const tres = cuadricula([['kardex', 'asistente'], ['estudio', 'fuentes']], ['kardex', 'asistente', 'estudio', 'fuentes'], { 'kardex+asistente': [0.4, 0.6], 'estudio+fuentes': [0.6, 0.4] })
    expect(tres.pistas).toEqual([0.4, 0.2, 0.4])
    expect(tres.celdas.kardex).toEqual({ columna: 1, fila: 1, filas: 1 })
    expect(tres.celdas.asistente).toEqual({ columna: 1, fila: 2, filas: 2 })
    expect(tres.celdas.estudio).toEqual({ columna: 2, fila: 1, filas: 2 })
    expect(tres.celdas.fuentes).toEqual({ columna: 2, fila: 3, filas: 1 })
  })
})

describe('Cuadrícula CSS', () => {
  it('reparte la altura: el mínimo común múltiplo de las pilas da las filas', () => {
    const c = cuadricula([['kardex', 'fuentes'], ['estudio'], ['asistente']], ['kardex', 'fuentes', 'estudio', 'asistente'])
    expect(c.filas).toBe(2)
    expect(c.celdas.kardex).toEqual({ columna: 1, fila: 1, filas: 1 })
    expect(c.celdas.fuentes).toEqual({ columna: 1, fila: 2, filas: 1 })
    expect(c.celdas.estudio).toEqual({ columna: 2, fila: 1, filas: 2 })
    const tres = cuadricula([['kardex', 'fuentes', 'asistente'], ['estudio']], ['kardex', 'fuentes', 'estudio', 'asistente'])
    expect(tres.filas).toBe(3)
    expect(tres.celdas.asistente).toEqual({ columna: 1, fila: 3, filas: 1 })
  })

  it('omite paneles ocultos y las columnas que quedan vacías', () => {
    const c = cuadricula([['kardex'], ['fuentes'], ['estudio'], ['asistente']], ['kardex', 'estudio', 'asistente'])
    expect(c.columnas).toEqual([['kardex'], ['estudio'], ['asistente']])
    expect(c.celdas.estudio).toEqual({ columna: 2, fila: 1, filas: 1 })
    expect(c.celdas.fuentes).toBeUndefined()
    const pila = cuadricula([['kardex', 'fuentes'], ['estudio'], ['asistente']], ['kardex', 'estudio', 'asistente'])
    expect(pila.filas).toBe(1)
    expect(pila.celdas.kardex).toEqual({ columna: 1, fila: 1, filas: 1 })
  })
})
