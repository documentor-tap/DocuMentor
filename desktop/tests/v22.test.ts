/**
 * v2.2 · Estrategias de prompts, rango de páginas en PDF, exportar/importar cuadernos,
 * reactivos nuevos (V/F y abiertos) con su evaluación, y «Mi Progreso».
 */
import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { Cuaderno, PreguntaExamen } from '../src/shared/tipos'
import { estrategiaDe, describirFuente } from '../src/main/ai/estrategias'
import { normalizarPreset, repartirReactivos, PRESET_PREDETERMINADO } from '../src/shared/preset'
import { contarPaginas, leerDocumento, unirPaginas, textoLocalContexto } from '../src/main/documentos'
import {
  crearCuaderno, cuadernoDesdeJson, describirRango, esAcierto, estaRespondida, preguntaDesdeJson, preguntaValida, rangoValido, sinResponder
} from '../src/shared/material'
import { empaquetarCuaderno, nombreExportacion, prepararImportacion } from '../src/shared/intercambio'
import { conceptoPresente, conceptosClaveDe, evaluarLocal } from '../src/shared/evaluacion'
import { evaluacionDesdeRespuesta } from '../src/main/ai/evaluador'
import { convertirPreguntas } from '../src/main/ai/agente'
import { Simulador } from '../src/main/ai/simulador'
import { calcularEstadisticas, claveDia, mejorRacha, rachaActual } from '../src/shared/estadisticas'

// ------------------------------------------------------------------ PDF de prueba (sin dependencias)

/** Arma un PDF válido con una línea de texto por página (Helvetica estándar). */
function crearPdf(paginas: string[]): Buffer {
  const objetos: string[] = []
  const n = paginas.length
  // 1 catálogo, 2 páginas, 3 fuente, luego (página, contenido) por cada una
  objetos.push('<< /Type /Catalog /Pages 2 0 R >>')
  const kids = paginas.map((_, i) => `${4 + i * 2} 0 R`).join(' ')
  objetos.push(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`)
  objetos.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  paginas.forEach((t, i) => {
    const flujo = `BT /F1 12 Tf 72 720 Td (${t}) Tj ET`
    objetos.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`)
    objetos.push(`<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`)
  })
  let salida = '%PDF-1.4\n'
  const offsets: number[] = []
  objetos.forEach((o, i) => {
    offsets.push(Buffer.byteLength(salida, 'latin1'))
    salida += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(salida, 'latin1')
  salida += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n` + offsets.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')
  salida += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(salida, 'latin1')
}

const TEXTO = `Ingeniería de requisitos
La ingeniería de requisitos es el proceso de descubrir, documentar y validar lo que debe hacer un sistema.
Un requisito funcional describe un servicio que el sistema debe ofrecer al usuario.
Los proyectos fallan porque los requisitos se definen de forma ambigua.
El 40% de los defectos se originan en la etapa de requisitos.
Las etapas del proceso son:
1. Elicitación
2. Análisis
3. Especificación
4. Validación`

// ------------------------------------------------------------------ estrategias

describe('estrategias de prompts (patrón Strategy)', () => {
  it('cada estilo produce un sistema distinto y la dificultad se combina con cualquiera', () => {
    const sistemas = new Set(['equilibrado', 'memorizacion', 'casos', 'feynman'].map((e) =>
      estrategiaDe({ estilo: e as never, dificultad: 'intermedio' }).sistema()))
    expect(sistemas.size).toBe(4)
    const feynman = estrategiaDe({ estilo: 'feynman', dificultad: 'avanzado' })
    expect(feynman.nombre).toBe('Técnica Feynman · Avanzado')
    expect(feynman.sistema()).toMatch(/Feynman/)
    expect(feynman.sistema()).toMatch(/NIVEL AVANZADO/)
    expect(estrategiaDe({ estilo: 'memorizacion', dificultad: 'introductorio' }).sistema()).toMatch(/NIVEL INTRODUCTORIO/)
    // Siempre pide solo JSON y se basa en la fuente
    for (const s of sistemas) expect(s).toMatch(/SOLO con un objeto JSON/)
  })

  it('sin preset usa la estrategia equilibrada intermedia con opción múltiple', () => {
    const e = estrategiaDe(null)
    expect(e.estilo).toBe('equilibrado')
    expect(e.dificultad).toBe('intermedio')
    const p = e.prompt('examen', 'texto de prueba', 6, [])
    expect(p).toMatch(/6 de OPCIÓN MÚLTIPLE/)
    expect(p).not.toMatch(/VERDADERO O FALSO|RESPUESTA ABIERTA/)
  })

  it('el examen reparte la cantidad entre los tipos de reactivo y da su formato JSON', () => {
    const e = estrategiaDe({ estilo: 'casos', dificultad: 'intermedio', reactivos: ['opcion', 'vf', 'abierta'] })
    const p = e.prompt('examen', 'Texto', 10, [])
    expect(p).toMatch(/EXACTAMENTE 10 preguntas/)
    expect(p).toMatch(/4 de OPCIÓN MÚLTIPLE/)
    expect(p).toMatch(/3 de VERDADERO O FALSO/)
    expect(p).toMatch(/3 de RESPUESTA ABIERTA/)
    expect(p).toContain('"tipo":"vf"')
    expect(p).toContain('"conceptosClave"')
    expect(p).toMatch(/mini caso práctico/)
  })

  it('las flashcards cambian de enfoque según el estilo', () => {
    const memo = estrategiaDe({ estilo: 'memorizacion' }).prompt('flashcards', 'T', 5, [])
    const feyn = estrategiaDe({ estilo: 'feynman' }).prompt('flashcards', 'T', 5, [])
    expect(memo).toMatch(/UN dato concreto/)
    expect(feyn).toMatch(/Explica con tus palabras/)
    expect(memo).toMatch(/EXACTAMENTE 5 flashcards/)
  })

  it('el prompt menciona el rango de páginas de los PDF de contexto', () => {
    const fuente = describirFuente('', [{ nombre: 'libro.pdf', ruta: 'x', tamanoBytes: 1, modificadoEn: '', paginas: { desde: 3, hasta: 9 } }])
    expect(fuente).toContain('«libro.pdf» (solo páginas 3 a 9)')
  })

  it('el prompt de evaluación es más exigente en avanzado', () => {
    const facil = estrategiaDe({ dificultad: 'introductorio' }).promptEvaluacion('¿Qué es?', 'Modelo', ['a'], 'resp')
    const dificil = estrategiaDe({ dificultad: 'avanzado' }).promptEvaluacion('¿Qué es?', 'Modelo', ['a'], 'resp')
    expect(facil).toMatch(/comprensivo/)
    expect(dificil).toMatch(/exigente/)
    expect(dificil).toContain('"puntaje"')
  })

  it('normaliza presets inválidos y reparte la cantidad sin perder elementos', () => {
    expect(normalizarPreset({ estilo: 'otro', dificultad: 3, reactivos: ['x'] })).toEqual(PRESET_PREDETERMINADO)
    expect(normalizarPreset({ estilo: 'casos', reactivos: ['abierta', 'vf'] })).toEqual({ estilo: 'casos', dificultad: 'intermedio', reactivos: ['vf', 'abierta'] })
    expect(repartirReactivos(10, ['opcion', 'vf', 'abierta'])).toEqual({ opcion: 4, vf: 3, abierta: 3 })
    expect(repartirReactivos(5, ['vf'])).toEqual({ opcion: 0, vf: 5, abierta: 0 })
    expect(repartirReactivos(3, [])).toEqual({ opcion: 3, vf: 0, abierta: 0 })
  })
})

// ------------------------------------------------------------------ simulador con preset

describe('simulador local con preset y reactivos nuevos', () => {
  const sim = new Simulador(() => 0.3)

  it('genera la mezcla pedida de opción múltiple, V/F y abiertas, todas válidas', () => {
    const preguntas = sim.generarExamen(TEXTO, 9, { estilo: 'equilibrado', dificultad: 'intermedio', reactivos: ['opcion', 'vf', 'abierta'] })
    expect(preguntas.length).toBeGreaterThanOrEqual(6)
    const tipos = new Set(preguntas.map((p) => p.tipo ?? 'opcion'))
    expect(tipos).toEqual(new Set(['opcion', 'vf', 'abierta']))
    for (const p of preguntas) expect(preguntaValida(p)).toBe(true)
    const vf = preguntas.find((p) => p.tipo === 'vf')!
    expect(vf.opciones).toEqual(['Verdadero', 'Falso'])
    expect(vf.justificacion).toBeTruthy()
    const abierta = preguntas.find((p) => p.tipo === 'abierta')!
    expect(abierta.conceptosClave!.length).toBeGreaterThan(0)
    expect(abierta.respuestaModelo).toBeTruthy()
  })

  it('sin preset sigue generando solo opción múltiple (compatibilidad)', () => {
    const preguntas = sim.generarExamen(TEXTO, 5)
    expect(preguntas.every((p) => p.tipo === undefined && p.opciones.length === 4)).toBe(true)
  })

  it('el estilo cambia la redacción y el orden de las flashcards', () => {
    const feynman = sim.generarFlashcards(TEXTO, 3, { estilo: 'feynman' })
    expect(feynman.some((f) => f.pregunta.startsWith('Explica con tus palabras'))).toBe(true)
    const casos = sim.generarFlashcards(TEXTO, 3, { estilo: 'casos' })
    expect(casos[0].pregunta).toMatch(/^Caso práctico/)
    expect(casos[0].pregunta).toMatch(/[Pp]or qué/)          // en casos prácticos van primero las causas
    const memo = sim.generarFlashcards(TEXTO, 2, { estilo: 'memorizacion' })
    expect(memo[0].pregunta).not.toMatch(/^Explica|^Caso/)
  })
})

// ------------------------------------------------------------------ rango de páginas

describe('rango de páginas en PDF', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dm-pdf-'))
  const ruta = join(dir, 'tres.pdf')
  writeFileSync(ruta, crearPdf(['Pagina uno alfa', 'Pagina dos beta', 'Pagina tres gamma']))

  it('cuenta las páginas de un PDF', async () => {
    expect(await contarPaginas(ruta)).toBe(3)
  })

  it('lee solo el rango pedido y guarda el total de páginas', async () => {
    const todo = await leerDocumento(ruta)
    expect(todo.totalPaginas).toBe(3)
    expect(todo.paginas).toBeUndefined()
    expect(todo.texto).toMatch(/alfa[\s\S]*beta[\s\S]*gamma/)
    const parte = await leerDocumento(ruta, { desde: 2, hasta: 3 })
    expect(parte.texto).not.toMatch(/alfa/)
    expect(parte.texto).toMatch(/beta[\s\S]*gamma/)
    expect(parte.paginas).toEqual({ desde: 2, hasta: 3 })
  })

  it('el texto local de un PDF de contexto respeta su rango', async () => {
    const ref = { nombre: 'tres.pdf', ruta, tamanoBytes: 1, modificadoEn: new Date().toISOString() }
    expect(await textoLocalContexto({ ...ref, paginas: { desde: 3, hasta: 3 } })).toBe('Pagina tres gamma')
    expect(await textoLocalContexto(ref)).toMatch(/alfa[\s\S]*gamma/)
  })

  it('valida y describe rangos', () => {
    expect(rangoValido({ desde: 2, hasta: 50 }, 10)).toEqual({ desde: 2, hasta: 10 })   // se recorta al total
    expect(rangoValido({ desde: 1, hasta: 10 }, 10)).toBeNull()                          // todo = sin rango
    expect(rangoValido({ desde: 5, hasta: 2 }, 10)).toBeNull()
    expect(rangoValido({ desde: 11, hasta: 12 }, 10)).toBeNull()
    expect(rangoValido({ desde: 0, hasta: 3 }, 10)).toBeNull()
    expect(unirPaginas(['a', 'b', 'c', 'd'], { desde: 2, hasta: 3 })).toBe('b\n\nc')
    expect(unirPaginas(['a', 'b'], null)).toBe('a\n\nb')
    expect(describirRango({ desde: 3, hasta: 7 }, 40)).toBe('págs. 3–7 de 40')
    expect(describirRango(null, 12)).toBe('12 páginas')
  })

  it('el rango de los contextos y del documento sobrevive al guardar el cuaderno', () => {
    const c = crearCuaderno('Libro', 'id-rango')
    const json = JSON.parse(JSON.stringify({
      ...c,
      documento: { nombre: 'a.pdf', ruta: 'a.pdf', texto: 'x', totalPaginas: 40, paginas: { desde: 3, hasta: 7 } },
      contextos: [{ nombre: 'b.pdf', ruta: 'b.pdf', tamanoBytes: 10, modificadoEn: c.creadoEn, paginas: { desde: 2, hasta: 4 } }]
    }))
    const leido = cuadernoDesdeJson(json)
    expect(leido.documento?.paginas).toEqual({ desde: 3, hasta: 7 })
    expect(leido.documento?.totalPaginas).toBe(40)
    expect(leido.contextos[0].paginas).toEqual({ desde: 2, hasta: 4 })
  })
})

// ------------------------------------------------------------------ exportar e importar

function cuadernoDePrueba(): Cuaderno {
  const c = crearCuaderno('Requisitos de software', 'cuaderno-original')
  return {
    ...c,
    documento: { nombre: 'req.txt', ruta: null, texto: TEXTO },
    flashcards: [{ pregunta: '¿Qué es?', respuesta: 'Algo', nivel: 'facil', repasadaEn: '2026-12-01T10:00:00.000Z' }],
    examen: [
      { enunciado: 'Pregunta', opciones: ['a', 'b', 'c', 'd'], correcta: 2, seleccionada: 2 },
      { tipo: 'vf', enunciado: 'Afirmación', opciones: ['Verdadero', 'Falso'], correcta: 1, seleccionada: -1, justificacion: 'Porque sí.' },
      { tipo: 'abierta', enunciado: 'Explica', opciones: [], correcta: -1, seleccionada: 0, respuestaModelo: 'Modelo', conceptosClave: ['uno', 'dos'],
        respuestaAlumno: 'uno', evaluacion: { puntaje: 50, retroalimentacion: 'Te faltó dos.', motor: 'Evaluación local' } }
    ],
    intentos: [{ fecha: '2026-12-01T10:00:00.000Z', aciertos: 1, total: 3, sincronizado: true }],
    preset: { estilo: 'feynman', dificultad: 'avanzado', reactivos: ['opcion', 'abierta'] }
  }
}

describe('exportar e importar cuadernos (.documentor.json)', () => {
  it('ida y vuelta sin perder material, preset ni reactivos nuevos', () => {
    const original = cuadernoDePrueba()
    const archivo = JSON.parse(JSON.stringify(empaquetarCuaderno(original, '2.2.0', new Date('2026-12-04T00:00:00Z'))))
    expect(archivo.formato).toBe('documentor-cuaderno')
    expect(archivo.app).toBe('DocuMentor 2.2.0')
    const ahora = new Date('2026-12-05T12:00:00Z')
    const r = prepararImportacion(archivo, () => false, () => 'nuevo', ahora)
    expect(r.duplicado).toBe(false)
    expect(r.exportadoEn).toBe('2026-12-04T00:00:00.000Z')
    expect(r.cuaderno.id).toBe('cuaderno-original')
    expect(r.cuaderno.examen).toHaveLength(3)
    expect(r.cuaderno.examen[1].tipo).toBe('vf')
    expect(r.cuaderno.examen[2].evaluacion?.puntaje).toBe(50)
    expect(r.cuaderno.preset).toEqual(original.preset)
    expect(r.cuaderno.flashcards[0].nivel).toBe('facil')
    expect(r.cuaderno.actualizadoEn).toBe(ahora.toISOString())
    expect(r.cuaderno.intentos[0].sincronizado).toBe(false)     // se sube a la cuenta de este equipo
  })

  it('si el cuaderno ya existe, crea una copia con id nuevo', () => {
    const archivo = JSON.parse(JSON.stringify(empaquetarCuaderno(cuadernoDePrueba(), '2.2.0')))
    const r = prepararImportacion(archivo, (id) => id === 'cuaderno-original', () => 'id-nuevo-123')
    expect(r.duplicado).toBe(true)
    expect(r.cuaderno.id).toBe('id-nuevo-123')
    expect(r.cuaderno.titulo).toBe('Requisitos de software (importado)')
  })

  it('acepta el JSON crudo de un cuaderno (incluida la v1.2)', () => {
    const crudo = { version: 1, id: 'v12-abc', titulo: 'De Java', creadoEn: '2026-10-01T00:00:00Z', flashcards: [], examen: [
      { enunciado: 'P', opciones: ['a', 'b', 'c', 'd'], correcta: 0, seleccionada: -1 }], intentos: [] }
    const r = prepararImportacion(crudo, () => false, () => 'x')
    expect(r.cuaderno.titulo).toBe('De Java')
    expect(r.cuaderno.examen[0].tipo).toBeUndefined()
  })

  it('rechaza archivos que no son cuadernos o de una versión más nueva', () => {
    expect(() => prepararImportacion({ formato: 'otra-app', cuaderno: {} }, () => false, () => 'x')).toThrow(/no es un cuaderno/)
    expect(() => prepararImportacion({ formato: 'documentor-cuaderno', version: 9, cuaderno: {} }, () => false, () => 'x')).toThrow(/más nueva/)
    expect(() => prepararImportacion({ formato: 'documentor-cuaderno', version: 1, cuaderno: { id: '../malo' } }, () => false, () => 'x')).toThrow(/no contiene un cuaderno válido/)
    expect(() => prepararImportacion([1, 2], () => false, () => 'x')).toThrow()
    expect(() => prepararImportacion({ name: 'documentor-desktop', version: '2.2.0' }, () => false, () => 'x')).toThrow(/no es un cuaderno de DocuMentor/)
  })

  it('sugiere un nombre de archivo seguro', () => {
    expect(nombreExportacion('Mate: unidad 1/2?')).toBe('Mate unidad 1 2.documentor.json')
  })
})

// ------------------------------------------------------------------ reactivos y evaluación de abiertas

describe('reactivos nuevos y compatibilidad', () => {
  it('las preguntas antiguas sin «tipo» siguen siendo de opción múltiple', () => {
    const p = preguntaDesdeJson({ enunciado: 'P', opciones: ['a', 'b', 'c', 'd'], correcta: 1, seleccionada: 1 })!
    expect(p.tipo).toBeUndefined()
    expect(esAcierto(p)).toBe(true)
    expect(preguntaDesdeJson({ enunciado: 'P', opciones: ['a', 'b'], correcta: 0, seleccionada: -1 })).toBeNull()
  })

  it('V/F y abiertas se validan y se califican', () => {
    const vf = preguntaDesdeJson({ tipo: 'vf', enunciado: 'A', opciones: ['Verdadero', 'Falso'], correcta: 0, seleccionada: 1 })!
    expect(estaRespondida(vf)).toBe(true)
    expect(esAcierto(vf)).toBe(false)
    const abierta = preguntaDesdeJson({ tipo: 'abierta', enunciado: 'E', opciones: [], respuestaModelo: 'M', conceptosClave: ['x'],
      evaluacion: { puntaje: 75, retroalimentacion: 'Bien', motor: 'IA' } })!
    expect(abierta.seleccionada).toBe(0)
    expect(esAcierto(abierta)).toBe(true)
    const limpia = sinResponder(abierta)
    expect(limpia.evaluacion).toBeUndefined()
    expect(estaRespondida(limpia)).toBe(false)
    expect(preguntaDesdeJson({ tipo: 'abierta', enunciado: 'E', opciones: [], respuestaModelo: 'M', conceptosClave: [] })).toBeNull()
  })

  it('convierte la respuesta de la IA con los tres tipos', () => {
    const json = { preguntas: [
      { tipo: 'opcion', enunciado: 'P1', opciones: ['a', 'b', 'c', 'd'], correcta: 0, justificacion: 'j' },
      { tipo: 'vf', enunciado: 'El cielo es verde', correcta: false, justificacion: 'Es azul.' },
      { tipo: 'vf', enunciado: 'Sin valor', correcta: 'quizá' },
      { tipo: 'abierta', enunciado: '¿Qué es la validación?', respuestaModelo: 'Comprobar que los requisitos reflejan lo que quiere el cliente.' },
      { tipo: 'abierta', enunciado: 'Vacía', respuestaModelo: '' }
    ] }
    const r: PreguntaExamen[] = convertirPreguntas(json, 10, () => 0)
    expect(r).toHaveLength(3)
    expect(r[1]).toMatchObject({ tipo: 'vf', opciones: ['Verdadero', 'Falso'], correcta: 1, justificacion: 'Es azul.' })
    expect(r[2].tipo).toBe('abierta')
    expect(r[2].conceptosClave!.length).toBeGreaterThan(0)       // si la IA no los da, se extraen de la respuesta modelo
    for (const p of r) expect(preguntaValida(p)).toBe(true)
  })
})

describe('evaluación de respuestas abiertas', () => {
  const conceptos = ['elicitación', 'análisis', 'especificación', 'validación']

  it('ignora mayúsculas, acentos y terminaciones', () => {
    expect(conceptoPresente('Validación', 'hay que VALIDACION de todo')).toBe(true)
    expect(conceptoPresente('requisito funcional', 'los requisitos funcionales describen servicios')).toBe(true)
    expect(conceptoPresente('especificación', 'se analiza el problema')).toBe(false)
  })

  it('califica de 0 a 100 según los conceptos presentes y explica qué faltó', () => {
    const completa = evaluarLocal(conceptos, 'Primero la elicitación, luego el análisis, la especificación y al final la validación.')
    expect(completa.puntaje).toBe(100)
    expect(completa.retroalimentacion).toMatch(/Muy bien/)
    const media = evaluarLocal(conceptos, 'Se hace la elicitación de necesidades y después el análisis del problema.')
    expect(media.puntaje).toBe(50)
    expect(media.retroalimentacion).toMatch(/Te faltó: especificación, validación/)
    expect(media.encontrados).toEqual(['elicitación', 'análisis'])
    expect(evaluarLocal(conceptos, '').puntaje).toBe(0)
    expect(evaluarLocal(conceptos, 'No sé la respuesta, la verdad.').puntaje).toBe(0)
  })

  it('una o dos palabras no bastan aunque acierten un concepto', () => {
    expect(evaluarLocal(['elicitación', 'análisis'], 'elicitación análisis').puntaje).toBeLessThanOrEqual(50)
  })

  it('extrae conceptos clave de una respuesta modelo', () => {
    const c = conceptosClaveDe('El 40% de los defectos se originan en la etapa de Requisitos.', 3)
    expect(c).toContain('40%')
    expect(c.length).toBeLessThanOrEqual(3)
  })

  it('lee la calificación que devuelve la IA', () => {
    expect(evaluacionDesdeRespuesta('{"puntaje": 85, "retroalimentacion": "Bien"}', 'm')).toMatchObject({ puntaje: 85, motor: 'm' })
    expect(evaluacionDesdeRespuesta('```json {"puntaje": 0.6, "retroalimentacion": "Regular"} ```', 'm').puntaje).toBe(60)
    expect(evaluacionDesdeRespuesta('{"puntaje": 140, "retroalimentacion": "x"}', 'm').puntaje).toBe(100)
    expect(() => evaluacionDesdeRespuesta('{"retroalimentacion": "x"}', 'm')).toThrow()
    expect(() => evaluacionDesdeRespuesta('{"puntaje": 50}', 'm')).toThrow()
  })
})

// ------------------------------------------------------------------ Mi Progreso

describe('Mi Progreso', () => {
  const hoy = new Date(2026, 11, 4, 15, 0)          // 4 de diciembre de 2026, hora local
  const dia = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString()

  it('calcula la racha actual y la mejor', () => {
    const dias = new Set(['2026-12-04', '2026-12-03', '2026-12-02', '2026-11-28', '2026-11-27', '2026-11-26', '2026-11-25'])
    expect(rachaActual(dias, hoy)).toBe(3)
    expect(mejorRacha(dias)).toBe(4)
    // Si hoy aún no se estudia, la racha cuenta hasta ayer
    expect(rachaActual(new Set(['2026-12-03', '2026-12-02']), hoy)).toBe(2)
    expect(rachaActual(new Set(['2026-12-01']), hoy)).toBe(0)
    expect(claveDia(hoy)).toBe('2026-12-04')
  })

  it('resume promedios, evolución y flashcards por cuaderno', () => {
    const a: Cuaderno = { ...crearCuaderno('Requisitos', 'a'),
      intentos: [
        { fecha: dia(2), aciertos: 5, total: 10, sincronizado: true },
        { fecha: dia(3), aciertos: 8, total: 10, sincronizado: true },
        { fecha: dia(4), aciertos: 2, total: 2, sincronizado: false, repaso: true }
      ],
      flashcards: [{ pregunta: 'p', respuesta: 'r', nivel: 'facil', repasadaEn: dia(4) }, { pregunta: 'p2', respuesta: 'r2' }, { pregunta: 'p3', respuesta: 'r3', nivel: 'dificil' }] }
    const b: Cuaderno = { ...crearCuaderno('Vacío', 'b') }
    const e = calcularEstadisticas([a, b], hoy)
    expect(e.rachaDias).toBe(3)
    expect(e.totalIntentos).toBe(2)                 // los repasos de falladas no cuentan como examen
    expect(e.promedioGeneral).toBe(65)
    expect(e.flashcardsDominadas).toBe(1)
    expect(e.flashcardsPendientes).toBe(2)
    expect(e.porCuaderno).toHaveLength(1)           // el cuaderno sin estudio no aparece
    expect(e.porCuaderno[0]).toMatchObject({ titulo: 'Requisitos', intentos: 2, promedio: 65, ultimo: 80, dominadas: 1, pendientes: 2 })
    expect(e.porCuaderno[0].evolucion.map((p) => p.porcentaje)).toEqual([50, 80])
    expect(e.actividad).toHaveLength(35)
    expect(e.actividad[34]).toEqual({ dia: '2026-12-04', cantidad: 2 })
  })
})
