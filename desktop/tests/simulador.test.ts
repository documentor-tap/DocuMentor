import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { Simulador } from '../src/main/ai/simulador'
import { fragmentar, responderLocal, resumirLocal } from '../src/main/ai/fuentes'
import { analizarTexto } from '../src/main/ai/analisis'

// Texto de prueba de ~300 palabras sobre hilos en Java (listas en bloque y en línea, aposiciones, «ocurre cuando»…).
const HILOS = readFileSync('tests/datos/hilos.txt', 'utf8')

describe('simulador local v2.2.1', () => {
  const sim = new Simulador(() => 0.3)

  it('reconoce definiciones, aposiciones, «ocurre cuando», «permite» y listas en línea', () => {
    const preguntas = analizarTexto(HILOS).conceptos.map((c) => c.pregunta)
    expect(preguntas).toContain('¿Qué es el interbloqueo (deadlock)?')
    expect(preguntas).toContain('¿Cuándo ocurre una condición de carrera?')
    expect(preguntas).toContain('¿Qué permite la programación concurrente?')
    expect(preguntas).toContain('¿Qué cinco estados tiene el ciclo de vida de un hilo?')
  })

  it('las flashcards no completan palabras sin valor ni el título', () => {
    const f = sim.generarFlashcards(HILOS, 25)
    expect(f.length).toBeGreaterThanOrEqual(10)
    for (const x of f) {
      expect(x.pregunta).not.toMatch(/Programación concurrente en Java/)
      expect(x.respuesta.trim().length).toBeGreaterThan(1)
    }
    expect(f.filter((x) => x.pregunta.startsWith('Completa:')).length).toBeLessThanOrEqual(Math.ceil(f.length / 3))
  })

  it('el examen usa opciones del propio texto antes que «Todas/Ninguna de las anteriores»', () => {
    const ps = sim.generarExamen(HILOS, 10)
    for (const p of ps) {
      expect(new Set(p.opciones.map((o) => o.toLowerCase())).size).toBe(4)
      expect(p.opciones.join(' ')).not.toMatch(/las anteriores/)
    }
  })

  it('mapa e infografía con etiquetas limpias', () => {
    const m = sim.generarMapaMental(HILOS)
    expect(m.titulo).toBe('Programación concurrente en Java')
    const subramas = m.ramas.flatMap((r) => r.subramas)
    expect(subramas.some((s) => /Elemento \d+ de/.test(s.detalle))).toBe(false)
    expect(subramas.some((s) => s.titulo === 'doInBackground')).toBe(true)
    const i = sim.generarInfografia(HILOS)
    expect(i.datosClave[0].valor).toBe('100 ms')
    expect(i.conclusion).toMatch(/^Por eso/)
    for (const s of i.secciones) for (const p of s.puntos) expect(p).not.toMatch(/^\d+\.\s/)
  })

  it('el resumen local no incluye viñetas y responde primero con el concepto', () => {
    const f = [{ nombre: 'hilos.txt', texto: HILOS }]
    const r = resumirLocal(f)
    expect(r.texto).not.toMatch(/(^|\s)\d\.\s/)
    expect(r.ideas.some((i) => i.startsWith('Estados del ciclo de vida de un hilo: nuevo, ejecutable'))).toBe(true)
    const p = responderLocal(fragmentar(f), '¿Qué es una condición de carrera?')
    expect(p.texto.split('\n')[1]).toMatch(/^• Condición de carrera: cuando/)
  })
})
