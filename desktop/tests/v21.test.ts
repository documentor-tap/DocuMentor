/** v2.1: layout modular, validación de fuentes, catálogo de modelos y cambio de carpeta. */
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { esLayoutOriginal, moverModulo, normalizarLayout, ordenCss } from '../src/shared/layout'
import { revisarTanda, validarArchivo } from '../src/shared/validacion'
import { crearCuaderno, cuadernoDesdeJson, resumenDe } from '../src/shared/material'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), getAppPath: () => tmpdir(), isReady: () => false }, safeStorage: { isEncryptionAvailable: () => false }, net: {} }))

const MB = 1024 * 1024

describe('Layout modular', () => {
  it('normaliza valores guardados (duplicados, basura y faltantes)', () => {
    // v2.3: el diseño base es Kárdex + Asistente apilados, Estudio y Fuentes
    expect(normalizarLayout(undefined)).toEqual(['kardex', 'asistente', 'estudio', 'fuentes'])
    expect(normalizarLayout(['estudio', 'estudio', 'x', 3])).toEqual(['estudio', 'kardex', 'fuentes', 'asistente'])
    // Un orden guardado antes de que el Asistente fuera módulo recibe el Asistente al final
    expect(normalizarLayout(['fuentes', 'kardex', 'estudio'])).toEqual(['fuentes', 'kardex', 'estudio', 'asistente'])
    // La fila de la v2.1 ya no es el diseño original: «Restaurar diseño original» lleva al de la v2.3
    expect(esLayoutOriginal(['kardex', 'fuentes', 'estudio', 'asistente'])).toBe(false)
    expect(esLayoutOriginal(undefined)).toBe(true)
    expect(esLayoutOriginal(['asistente', 'kardex', 'fuentes', 'estudio'])).toBe(false)
    expect(esLayoutOriginal(['fuentes', 'kardex', 'estudio'])).toBe(false)
  })

  it('mueve un módulo antes o después de otro', () => {
    const o = ['kardex', 'fuentes', 'estudio', 'asistente'] as const
    expect(moverModulo(o, 'estudio', 'kardex', 'antes')).toEqual(['estudio', 'kardex', 'fuentes', 'asistente'])
    expect(moverModulo(o, 'kardex', 'estudio', 'despues')).toEqual(['fuentes', 'estudio', 'kardex', 'asistente'])
    expect(moverModulo(o, 'asistente', 'kardex', 'despues')).toEqual(['kardex', 'asistente', 'fuentes', 'estudio'])
    expect(moverModulo(o, 'fuentes', 'fuentes', 'antes')).toEqual([...o])
    expect(ordenCss(['asistente', 'estudio', 'kardex', 'fuentes'])).toEqual({ asistente: 0, estudio: 1, kardex: 2, fuentes: 3 })
  })
})

describe('Validación de «Agregar fuentes»', () => {
  it('fuente principal: .txt, .md y .pdf hasta 50 MB', () => {
    expect(validarArchivo({ nombre: 'apuntes.MD', bytes: 10 }, 'principal').ok).toBe(true)
    expect(validarArchivo({ nombre: 'tema.docx', bytes: 10 }, 'principal').motivo).toMatch(/\.docx/)
    expect(validarArchivo({ nombre: 'vacio.txt', bytes: 0 }, 'principal').motivo).toMatch(/vacío/)
    expect(validarArchivo({ nombre: 'enorme.pdf', bytes: 51 * MB }, 'principal').motivo).toMatch(/máximo es 50(.0)? MB/)
  })

  it('contexto: solo PDF, máximo 5 y 20 MB en total', () => {
    expect(validarArchivo({ nombre: 'notas.txt', bytes: 10 }, 'contexto').ok).toBe(false)
    expect(validarArchivo({ nombre: 'grande.pdf', bytes: 11 * MB }, 'contexto').motivo).toMatch(/máximo es 10(.0)? MB/)
    const r = revisarTanda([
      { nombre: 'a.pdf', bytes: 4 * MB }, { nombre: 'b.pdf', bytes: 4 * MB }, { nombre: 'c.pdf', bytes: 4 * MB }
    ], 'contexto', { contextos: 3, bytesContexto: 10 * MB })
    expect(r.map((x) => x.ok)).toEqual([true, true, false])   // 10 + 4 + 4 = 18 MB; el tercero rebasa el máximo de 5
    const t = revisarTanda([{ nombre: 'a.pdf', bytes: 6 * MB }, { nombre: 'b.pdf', bytes: 6 * MB }], 'contexto', { contextos: 0, bytesContexto: 10 * MB })
    expect(t[1].motivo).toMatch(/20(.0)? MB en total/)
  })

  it('principal: solo cuenta el primer archivo válido de la tanda', () => {
    const r = revisarTanda([{ nombre: 'x.exe', bytes: 5 }, { nombre: 'a.txt', bytes: 5 }, { nombre: 'b.txt', bytes: 5 }], 'principal', { contextos: 0, bytesContexto: 0 })
    expect(r.map((x) => x.ok)).toEqual([false, true, false])
  })
})

describe('Respaldo por cuaderno (compatibilidad con la v1.2)', () => {
  it('respaldarEnNube ausente = sí; solo se guarda cuando es false', () => {
    const c = crearCuaderno('Prueba', 'abc12345')
    expect(cuadernoDesdeJson(c).respaldarEnNube).toBeUndefined()
    expect(resumenDe(c).respaldarEnNube).toBe(true)
    const apagado = cuadernoDesdeJson({ ...c, respaldarEnNube: false })
    expect(apagado.respaldarEnNube).toBe(false)
    expect(resumenDe(apagado).respaldarEnNube).toBe(false)
    expect(cuadernoDesdeJson({ ...c, respaldarEnNube: 'no' }).respaldarEnNube).toBeUndefined()
  })
})

describe('Catálogo de modelos gratuitos', () => {
  const respuesta = {
    data: [
      { id: 'meta-llama/llama-3.3-70b-instruct:free', name: 'Llama 3.3 70B (free)', context_length: 131072, pricing: { prompt: '0', completion: '0' } },
      { id: 'openai/gpt-5', name: 'GPT-5', pricing: { prompt: '0.00001', completion: '0.00003' } },
      { id: 'tramposo/modelo:free', name: 'Precio oculto', pricing: { prompt: '0.000001', completion: '0' } },
      { id: 'gratis/sin-sufijo', name: 'Sin sufijo', pricing: { prompt: '0', completion: '0' } },
      { id: 'google/imagen:free', name: 'Solo imágenes', pricing: { prompt: '0', completion: '0' }, architecture: { output_modalities: ['image'] } },
      { id: 'meta-llama/llama-guard-4:free', name: 'Guard', pricing: { prompt: '0', completion: '0' } },
      { id: 'google/gemma-3-27b-it:free', name: 'Gemma 3 27B (free)', context_length: 96000, pricing: { prompt: 0, completion: 0 } }
    ]
  }

  it('solo acepta «:free» con precio 0 que generen texto', async () => {
    const { filtrarCatalogo } = await import('../src/main/ai/catalogo')
    const ids = filtrarCatalogo(respuesta).map((m) => m.id)
    expect(ids).toEqual(['google/gemma-3-27b-it:free', 'meta-llama/llama-3.3-70b-instruct:free'])
    expect(filtrarCatalogo(null)).toEqual([])
  })

  it('caché local de 24 h que nunca devuelve modelos de pago', async () => {
    const { escribirCache, leerCache, cacheVigente, VIGENCIA_CACHE_MS } = await import('../src/main/ai/catalogo')
    const ruta = join(mkdtempSync(join(tmpdir(), 'dm-cat-')), 'catalogo.json')
    const ahora = Date.now()
    escribirCache({ fecha: ahora, modelos: [{ id: 'a/b:free', nombre: 'A', contexto: 1 }] }, ruta)
    expect(cacheVigente(leerCache(ruta), ahora + 1000)).toBe(true)
    expect(cacheVigente(leerCache(ruta), ahora + VIGENCIA_CACHE_MS + 1)).toBe(false)
    writeFileSync(ruta, JSON.stringify({ fecha: ahora, modelos: [{ id: 'openai/gpt-5', nombre: 'pago' }, { id: 'a/b:free' }] }))
    expect(leerCache(ruta)!.modelos.map((m) => m.id)).toEqual(['a/b:free'])
  })
})

describe('Cambio de carpeta de cuadernos', () => {
  const guardarEn = (dir: string, id: string, titulo: string, fecha: string) =>
    writeFileSync(join(dir, `${id}.json`), JSON.stringify({ ...crearCuaderno(titulo, id), actualizadoEn: fecha }))

  it('copia y verifica los cuadernos, conserva el más reciente y no toca el origen', async () => {
    const { migrarCuadernos, inspeccionar } = await import('../src/main/almacen')
    const origen = mkdtempSync(join(tmpdir(), 'dm-org-'))
    const destino = mkdtempSync(join(tmpdir(), 'dm-dst-'))
    guardarEn(origen, 'aaaa1111', 'Uno', '2026-12-01T10:00:00.000Z')
    guardarEn(origen, 'bbbb2222', 'Dos', '2026-12-01T10:00:00.000Z')
    writeFileSync(join(origen, 'cccc3333.json'), '{dañado')
    writeFileSync(join(origen, 'indice.json'), '{}')
    guardarEn(destino, 'bbbb2222', 'Dos (más nuevo)', '2026-12-02T10:00:00.000Z')

    const r = await migrarCuadernos(origen, destino)
    expect(r).toEqual({ copiados: 1, omitidos: 2 })   // el dañado y el que ya era más nuevo
    expect(JSON.parse(readFileSync(join(destino, 'bbbb2222.json'), 'utf8')).titulo).toBe('Dos (más nuevo)')
    expect(existsSync(join(destino, 'aaaa1111.json'))).toBe(true)
    expect(readdirSync(destino).some((n) => n.endsWith('.tmp'))).toBe(false)
    expect(readdirSync(origen).sort()).toEqual(['aaaa1111.json', 'bbbb2222.json', 'cccc3333.json', 'indice.json'])

    const info = await inspeccionar(origen)
    expect(info.cuadernos).toBe(2)
    expect(info.danados).toBe(1)
    expect(info.indiceOk).toBe(false)
  })

  it('detecta una carpeta sana con índice al día', async () => {
    const { inspeccionar } = await import('../src/main/almacen')
    const dir = mkdtempSync(join(tmpdir(), 'dm-ok-'))
    guardarEn(dir, 'aaaa1111', 'Uno', '2026-12-01T10:00:00.000Z')
    writeFileSync(join(dir, 'indice.json'), JSON.stringify({ version: 1, cuadernos: [{ id: 'aaaa1111' }] }))
    const info = await inspeccionar(dir)
    expect(info).toMatchObject({ cuadernos: 1, indiceOk: true, danados: 0 })
    expect((await inspeccionar(join(dir, 'no-existe'))).cuadernos).toBe(0)
  })
})
