import { describe, expect, it } from 'vitest'
import {
  ajustar, claveCuaderno, contarPalabras, cuadernoContiene, cuadernoDesdeJson, crearCuaderno, infografiaDesdeJson,
  mapaDesdeJson, maximoPorPalabras, resumenFuentes
} from '../src/shared/material'
import { ordenar, esPequeno } from '../src/main/ai/enrutador'
import { Simulador } from '../src/main/ai/simulador'
import { convertirFlashcards, convertirPreguntas, extraerObjetoJson } from '../src/main/ai/agente'

const EJEMPLO = `El proceso de ingeniería de requisitos consta de cuatro actividades principales:
1. Estudio de viabilidad.
2. Obtención y análisis de requisitos.
3. Especificación de requisitos.
4. Validación de requisitos.

La validación es crucial porque un error en esta etapa costará hasta 100 veces más si se descubre durante el mantenimiento.

Un requisito funcional es una declaración de los servicios que debe proporcionar el sistema. Un requisito no funcional es una restricción sobre los servicios o funciones que ofrece el sistema, como el tiempo de respuesta o la seguridad.

El estudio de viabilidad consiste en evaluar si el sistema contribuye a los objetivos de la organización.`

describe('límites de generación (LimitesGeneracion)', () => {
  it('1 elemento por cada 20 palabras, máximo 25', () => {
    expect(contarPalabras('  uno  dos\ntres ')).toBe(3)
    expect(maximoPorPalabras(0)).toBe(0)
    expect(maximoPorPalabras(1)).toBe(1)
    expect(maximoPorPalabras(105)).toBe(6)
    expect(maximoPorPalabras(10_000)).toBe(25)
    expect(ajustar(40, 18)).toBe(18)
    expect(ajustar(0, 18)).toBe(1)
  })
})

describe('formato de cuaderno compatible con la v1.2', () => {
  it('lee un JSON de Java y descarta lo dañado', () => {
    const c = cuadernoDesdeJson({
      version: 1, id: 'abc-123', titulo: '  Requisitos  ', creadoEn: '2026-11-01T10:00:00Z', actualizadoEn: '2026-11-02T10:00:00Z',
      documento: { nombre: 'ejemplo.txt', ruta: 'C:\\x\\ejemplo.txt', texto: 'hola' },
      contextos: [{ nombre: 'a.pdf', ruta: 'C:\\a.pdf', tamanoBytes: 10, modificadoEn: '2026-11-01T10:00:00Z' }, { nombre: 'sin ruta' }],
      flashcards: [{ pregunta: 'P', respuesta: 'R' }, { pregunta: '', respuesta: 'x' }],
      examen: [{ enunciado: 'E', opciones: ['a', 'b', 'c', 'd'], correcta: 2, seleccionada: 1 }, { enunciado: 'mal', opciones: ['a'], correcta: 0 }],
      mapaMental: { titulo: 'M', ramas: [{ titulo: 'R1', subramas: [{ titulo: 'S', detalle: 'd' }] }] },
      infografia: null,
      intentos: [{ fecha: '2026-11-02T10:00:00Z', aciertos: 3, total: 4, sincronizado: false }, { aciertos: 9, total: 4 }]
    })
    expect(c.titulo).toBe('Requisitos')
    expect(c.contextos).toHaveLength(1)
    expect(c.flashcards).toHaveLength(1)
    expect(c.examen).toHaveLength(1)
    expect(c.examen[0].seleccionada).toBe(1)
    expect(c.mapaMental?.ramas).toHaveLength(1)
    expect(c.intentos).toHaveLength(1)
    expect(resumenFuentes(c)).toBe('ejemplo.txt + 1 PDF')
    expect(cuadernoContiene(c, 'hola')).toBe(true)
  })
  it('rechaza ids que podrían salir de la carpeta', () => {
    expect(() => cuadernoDesdeJson({ id: '../x', titulo: 't' })).toThrow()
  })
  it('genera claves cortas y estables', () => {
    const c = crearCuaderno('Requisitos de software', 'id-fijo')
    expect(claveCuaderno(c)).toMatch(/^REQ-\d{3}$/)
    expect(claveCuaderno(c)).toBe(claveCuaderno(c))
  })
})

describe('mapa mental e infografía', () => {
  it('limita ramas, subramas y textos', () => {
    const ramas = Array.from({ length: 12 }, (_, i) => ({ titulo: `R${i}`, subramas: Array.from({ length: 9 }, (_, j) => `S${j}`) }))
    const m = mapaDesdeJson({ titulo: 'x'.repeat(200), ramas })
    expect(m.ramas).toHaveLength(8)
    expect(m.ramas[0].subramas).toHaveLength(6)
    expect(m.titulo.length).toBeLessThanOrEqual(80)
  })
  it('la infografía necesita secciones con puntos', () => {
    expect(() => infografiaDesdeJson({ titulo: 'T', secciones: [{ titulo: 'vacía', puntos: [] }] })).toThrow()
    const i = infografiaDesdeJson({ titulo: 'T', datosClave: [{ valor: '85%', etiqueta: 'algo' }], secciones: [{ titulo: 'S', puntos: ['a'] }] })
    expect(i.datosClave).toHaveLength(1)
  })
})

describe('enrutador de modelos gratis', () => {
  it('nunca devuelve modelos de pago', () => {
    const r = ordenar('flashcards', ['openai/gpt-4o', 'meta-llama/llama-3.3-70b-instruct:free'], [])
    expect(r).toEqual(['meta-llama/llama-3.3-70b-instruct:free'])
    expect(ordenar('flashcards', ['openai/gpt-4o'], [])).toEqual(['openrouter/free'])
  })
  it('las herramientas visuales prueban primero modelos grandes del catálogo', () => {
    const r = ordenar('mapa_mental', ['openrouter/free'], ['google/gemma-3-4b-it:free', 'qwen/qwen3-235b-a22b:free', 'meta-llama/llama-3.3-70b-instruct:free'])
    expect(r[0]).toBe('qwen/qwen3-235b-a22b:free')
    expect(r).toContain('openrouter/free')
    expect(esPequeno('google/gemma-3-4b-it:free')).toBe(true)
  })
})

describe('respuestas de la IA', () => {
  it('extrae el JSON aunque venga con razonamiento o markdown', () => {
    const json = extraerObjetoJson('<think>pienso</think>```json\n{"flashcards":[{"pregunta":"A","respuesta":"B"}]}\n```')
    expect(convertirFlashcards(json, 5)).toEqual([{ pregunta: 'A', respuesta: 'B' }])
  })
  it('descarta preguntas mal formadas y respeta la correcta al barajar', () => {
    const json = { preguntas: [
      { enunciado: 'Q1', opciones: ['A) uno', 'B) dos', 'C) tres', 'D) cuatro'], correcta: 'B' },
      { enunciado: 'Q2', opciones: ['x', 'x', 'y', 'z'], correcta: 0 },
      { enunciado: 'Q3', opciones: ['a', 'b', 'c'], correcta: 0 }
    ] }
    const p = convertirPreguntas(json, 10)
    expect(p).toHaveLength(1)
    expect(p[0].opciones[p[0].correcta]).toBe('dos')
  })
})

describe('simulador local', () => {
  const sim = new Simulador(() => 0.42)
  it('genera flashcards a partir de listas, definiciones, causas y cifras', () => {
    const f = sim.generarFlashcards(EJEMPLO, 25)
    expect(f.length).toBeGreaterThanOrEqual(5)
    expect(f[0].pregunta).toBe('¿De qué consta el proceso de ingeniería de requisitos? (cuatro actividades principales)')
    expect(f.some((x) => x.pregunta.startsWith('¿Por qué'))).toBe(true)
    expect(f.some((x) => x.pregunta === '¿Qué es un requisito funcional?')).toBe(true)
  })
  it('cada pregunta de examen tiene 4 opciones distintas y una correcta', () => {
    for (const p of sim.generarExamen(EJEMPLO, 10)) {
      expect(p.opciones).toHaveLength(4)
      expect(new Set(p.opciones.map((o) => o.toLowerCase())).size).toBe(4)
      expect(p.correcta).toBeGreaterThanOrEqual(0)
    }
  })
  it('arma mapa mental e infografía sin Internet', () => {
    const m = sim.generarMapaMental(EJEMPLO)
    expect(m.ramas.length).toBeGreaterThan(0)
    const i = sim.generarInfografia(EJEMPLO)
    expect(i.secciones.length).toBeGreaterThan(0)
    expect(i.datosClave.length).toBeGreaterThanOrEqual(2)
  })
})
