import { describe, expect, it } from 'vitest'
import { conJustificacion, convertirPreguntas } from '../src/main/ai/agente'
import { justificacionDesdeTexto } from '../src/main/ai/fuentes'
import { Simulador } from '../src/main/ai/simulador'
import { calificacionActual, crearCuaderno, cuadernoDesdeJson, esPendiente, rondaDe } from '../src/shared/material'

const CELULA = `La célula
La célula es la unidad básica de la vida y todos los organismos están formados por una o más células.
La mitocondria produce la energía de la célula mediante la respiración celular y genera ATP.
Los cloroplastos están presentes en las células vegetales y realizan la fotosíntesis a partir de la luz solar.
La membrana plasmática regula el paso de sustancias entre el interior y el exterior de la célula.`

const pregunta = (correcta: number, seleccionada = -1) => ({
  enunciado: '¿Qué organelo produce la energía de la célula?',
  opciones: ['Cloroplasto', 'Mitocondria', 'Ribosoma', 'Núcleo'], correcta, seleccionada
})

describe('flashcards con autoevaluación', () => {
  it('conserva el nivel válido y descarta el inválido; un cuaderno viejo no gana campos', () => {
    const base = crearCuaderno('Repaso', 'abc-200')
    const c = cuadernoDesdeJson(JSON.parse(JSON.stringify({
      ...base,
      flashcards: [
        { pregunta: 'a?', respuesta: 'a', nivel: 'facil', repasadaEn: '2026-12-04T10:00:00Z' },
        { pregunta: 'b?', respuesta: 'b', nivel: 'imposible' },
        { pregunta: 'c?', respuesta: 'c' }
      ]
    })))
    expect(c.flashcards.map((f) => f.nivel)).toEqual(['facil', undefined, undefined])
    expect(c.flashcards[0].repasadaEn).toBe('2026-12-04T10:00:00.000Z')
    expect(JSON.stringify(c.flashcards[2])).toBe('{"pregunta":"c?","respuesta":"c"}')
  })

  it('pendiente = sin calificar o difícil', () => {
    expect(esPendiente({ pregunta: 'x', respuesta: 'y' })).toBe(true)
    expect(esPendiente({ pregunta: 'x', respuesta: 'y', nivel: 'dificil' })).toBe(true)
    expect(esPendiente({ pregunta: 'x', respuesta: 'y', nivel: 'bien' })).toBe(false)
    expect(esPendiente({ pregunta: 'x', respuesta: 'y', nivel: 'facil' })).toBe(false)
  })
})

describe('examen: justificación', () => {
  it('toma de la fuente la oración que contiene la respuesta correcta', () => {
    expect(justificacionDesdeTexto(CELULA, pregunta(1))).toContain('La mitocondria produce la energía')
    expect(justificacionDesdeTexto('', pregunta(1))).toBe('')
    expect(justificacionDesdeTexto(CELULA, { ...pregunta(3), opciones: ['a', 'b', 'c', 'Golgi'] })).toBe('')
  })

  it('no justifica con un subtítulo ni con la misma oración del enunciado', () => {
    const cloze = { enunciado: 'Completa: La mitocondria produce la energía de la célula mediante la ____ celular y genera ATP.', opciones: ['respiración', 'fotosíntesis', 'mitosis', 'difusión'], correcta: 0 }
    expect(justificacionDesdeTexto(CELULA, cloze)).toBe('')
    const titulo = { enunciado: '¿Cuál es la unidad básica de la vida?', opciones: ['La célula', 'El átomo', 'El tejido', 'El órgano'], correcta: 0 }
    expect(justificacionDesdeTexto(CELULA, titulo)).toMatch(/^La célula es la unidad básica/)
  })

  it('lee la justificación del modelo y rellena la que falte con la fuente', () => {
    const json = {
      preguntas: [
        { ...pregunta(1), justificacion: 'Porque la mitocondria hace la respiración celular.' },
        pregunta(1)
      ]
    }
    const ps = conJustificacion(convertirPreguntas(json, 5, () => 0), CELULA)
    expect(ps[0].justificacion).toBe('Porque la mitocondria hace la respiración celular.')
    expect(ps[1].justificacion).toContain('mitocondria produce')
    for (const p of ps) expect(p.opciones[p.correcta]).toBe('Mitocondria')
  })

  it('el simulador justifica sus preguntas con oraciones del texto', () => {
    const ps = new Simulador(() => 0.42).generarExamen(CELULA, 4)
    expect(ps.length).toBeGreaterThan(0)
    const conJ = ps.filter((p) => p.justificacion)
    expect(conJ.length).toBeGreaterThan(0)
    for (const p of conJ) expect(CELULA).toContain(p.justificacion!)
  })

  it('guarda la justificación y un cuaderno viejo sigue sin ella', () => {
    const base = crearCuaderno('Examen', 'abc-201')
    const c = cuadernoDesdeJson(JSON.parse(JSON.stringify({ ...base, examen: [{ ...pregunta(1), justificacion: '  Así es. ' }, pregunta(1)] })))
    expect(c.examen[0].justificacion).toBe('Así es.')
    expect('justificacion' in c.examen[1]).toBe(false)
  })
})

describe('examen: repetir solo las falladas', () => {
  it('la ronda guardada se valida y sin ronda es el examen completo', () => {
    const base = crearCuaderno('Ronda', 'abc-202')
    const examen = [pregunta(1, 1), pregunta(1, 0), pregunta(1, 2)]
    const c = cuadernoDesdeJson(JSON.parse(JSON.stringify({ ...base, examen, rondaExamen: [2, 1, 1, 9, -1, 'x'] })))
    expect(c.rondaExamen).toEqual([2, 1])
    expect(rondaDe(c)).toEqual([2, 1])
    expect(rondaDe({ examen, rondaExamen: undefined })).toEqual([0, 1, 2])
    expect(rondaDe({ examen, rondaExamen: [7] })).toEqual([0, 1, 2])
  })

  it('el intento de repaso tiene su propio total y no cambia la calificación del cuaderno', () => {
    const base = crearCuaderno('Intentos', 'abc-203')
    const c = cuadernoDesdeJson(JSON.parse(JSON.stringify({
      ...base,
      intentos: [
        { fecha: '2026-12-04T10:00:00Z', aciertos: 6, total: 10, sincronizado: false },
        { fecha: '2026-12-04T10:05:00Z', aciertos: 4, total: 4, sincronizado: false, repaso: true }
      ]
    })))
    expect(c.intentos[1]).toMatchObject({ total: 4, repaso: true })
    expect('repaso' in c.intentos[0]).toBe(false)
    expect(calificacionActual(c)).toBe(60)
  })
})
