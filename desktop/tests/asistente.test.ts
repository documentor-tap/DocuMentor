import { describe, expect, it } from 'vitest'
import { buscarRelevantes, fragmentar, oraciones, responderLocal, resumirLocal, tituloLocal } from '../src/main/ai/fuentes'
import { extraerCitas, fragmentosParaPregunta, limpiarTituloSugerido } from '../src/main/ai/asistente'
import { asistenteDesdeJson, crearCuaderno, cuadernoDesdeJson, MAXIMO_MENSAJES_CHAT } from '../src/shared/material'

const CELULA = `La célula
La célula es la unidad básica de la vida y todos los organismos están formados por una o más células.
Las células procariotas no tienen núcleo definido; su material genético está disperso en el citoplasma.
Las células eucariotas tienen un núcleo rodeado por una membrana nuclear que protege el ADN.
La mitocondria produce la energía de la célula mediante la respiración celular y genera ATP.
Los cloroplastos están presentes en las células vegetales y realizan la fotosíntesis a partir de la luz solar.
La membrana plasmática regula el paso de sustancias entre el interior y el exterior de la célula.`

const PDF = `El ciclo de Krebs ocurre en la matriz mitocondrial. Durante el ciclo se liberan electrones que alimentan la cadena respiratoria.
La cadena de transporte de electrones produce la mayor parte del ATP en las células aeróbicas.`

const fuentes = [{ nombre: 'celula.txt', texto: CELULA }, { nombre: 'krebs.pdf', texto: PDF }]

describe('fuentes locales', () => {
  it('separa oraciones y fragmentos conservando la fuente', () => {
    expect(oraciones('Uno dos tres. Cuatro cinco seis.\n\nSiete ocho.')).toEqual(['Uno dos tres.', 'Cuatro cinco seis.', 'Siete ocho.'])
    const fr = fragmentar(fuentes, 200)
    expect(fr.length).toBeGreaterThan(2)
    expect(new Set(fr.map((f) => f.fuente))).toEqual(new Set(['celula.txt', 'krebs.pdf']))
  })

  it('encuentra el fragmento relevante aunque cambie el plural o los acentos', () => {
    const r = buscarRelevantes(fragmentar(fuentes, 160), '¿Qué produce la mitocondria?')
    expect(r[0].texto.toLowerCase()).toContain('mitocondria')
    expect(buscarRelevantes(fragmentar(fuentes, 160), 'fotosintesis')[0].texto).toContain('fotosíntesis')
    expect(buscarRelevantes(fragmentar(fuentes, 160), 'futbol americano')).toEqual([])
  })

  it('responde con citas o dice que no lo encontró', () => {
    const fr = fragmentar(fuentes, 160)
    const r = responderLocal(fr, '¿Dónde ocurre el ciclo de Krebs?')
    expect(r.texto).toContain('matriz mitocondrial')
    expect(r.fuentes).toContain('krebs.pdf')
    const no = responderLocal(fr, 'resultado del partido de futbol')
    expect(no.texto).toMatch(/No encontré/)
    expect(no.fuentes).toEqual([])
  })

  it('resume con oraciones reales de las fuentes, sin repetir', () => {
    const r = resumirLocal(fuentes)
    const todas = [...oraciones(CELULA), ...oraciones(PDF)]
    const partes = oraciones(r.texto)
    expect(partes.length).toBeGreaterThan(1)
    for (const p of partes) expect(todas).toContain(p)
    expect(new Set(r.ideas).size).toBe(r.ideas.length)
    for (const i of r.ideas) expect(partes).not.toContain(i)
  })

  it('usa el encabezado como título o los términos más frecuentes', () => {
    expect(tituloLocal(fuentes)).toBe('La célula')
    const t = tituloLocal([{ nombre: 'x', texto: 'Las redes neuronales aprenden. Las redes neuronales profundas usan capas. Las capas de redes transforman datos.' }])
    expect(t.toLowerCase()).toContain('redes')
  })
})

describe('respuestas del modelo', () => {
  const usados = fragmentar(fuentes, 160)

  it('quita las citas [n] y devuelve sus fuentes', () => {
    const i = usados.findIndex((f) => f.fuente === 'krebs.pdf') + 1
    const r = extraerCitas(`Ocurre en la matriz mitocondrial [${i}]. También [1, ${i}].`, usados)
    expect(r.texto).toBe('Ocurre en la matriz mitocondrial. También.')
    expect(r.fuentes.sort()).toEqual(['celula.txt', 'krebs.pdf'])
    expect(extraerCitas('No encuentro esa información en tus fuentes. [1]', usados).fuentes).toEqual([])
  })

  it('usa la pregunta anterior para preguntas de seguimiento', () => {
    const r = fragmentosParaPregunta(usados, '¿y dónde ocurre?', [{ rol: 'usuario', texto: 'Háblame del ciclo de Krebs', fecha: '' }])
    expect(r.some((f) => f.texto.includes('Krebs'))).toBe(true)
  })

  it('limpia el título sugerido', () => {
    expect(limpiarTituloSugerido('Título: «La célula y sus organelos».')).toBe('La célula y sus organelos')
    expect(limpiarTituloSugerido('<think>pienso</think>"Ciclo de Krebs"')).toBe('Ciclo de Krebs')
  })
})

describe('formato del cuaderno', () => {
  it('un cuaderno de la v1.2 (sin asistente) se lee igual', () => {
    const c = cuadernoDesdeJson(JSON.parse(JSON.stringify(crearCuaderno('Viejo', 'abc-123'))))
    expect(c.asistente).toBeUndefined()
    expect(JSON.stringify(c)).not.toContain('asistente')
  })

  it('conserva resumen y chat, descarta mensajes inválidos y limita el historial', () => {
    const base = crearCuaderno('Nuevo', 'abc-124')
    const chat = Array.from({ length: MAXIMO_MENSAJES_CHAT + 10 }, (_, i) => ({ rol: i % 2 ? 'asistente' : 'usuario', texto: `m${i}`, fecha: '2026-12-04T10:00:00Z' }))
    const json = {
      ...base,
      asistente: {
        resumen: { texto: 'Resumen', ideas: ['a', '', 'b'], motor: 'x:free', fecha: '2026-12-04T10:00:00Z', fuentes: ['doc.txt'] },
        chat: [{ rol: 'sistema', texto: 'no' }, { rol: 'usuario', texto: '' }, ...chat]
      }
    }
    const c = cuadernoDesdeJson(JSON.parse(JSON.stringify(json)))
    expect(c.asistente?.resumen?.ideas).toEqual(['a', 'b'])
    expect(c.asistente?.chat.length).toBe(MAXIMO_MENSAJES_CHAT)
    expect(c.asistente?.chat.at(-1)?.texto).toBe(`m${MAXIMO_MENSAJES_CHAT + 9}`)
    expect(asistenteDesdeJson({ resumen: null, chat: [] }, '')).toBeNull()
  })
})

describe('encabezados y guardado', () => {
  it('no pega un subtítulo a la oración siguiente', () => {
    expect(oraciones('Organelos principales\nLa membrana plasmática rodea a la célula.\nY controla el paso.'))
      .toEqual(['Organelos principales', 'La membrana plasmática rodea a la célula.', 'Y controla el paso.'])
  })

  it('reintenta el renombrado cuando Windows bloquea el archivo (EPERM)', async () => {
    const { renombrarConReintentos } = await import('../src/main/cuadernos')
    let llamadas = 0
    const falla = async () => {
      llamadas++
      if (llamadas < 3) throw Object.assign(new Error('bloqueado'), { code: 'EPERM' })
    }
    await renombrarConReintentos('a', 'b', falla as never)
    expect(llamadas).toBe(3)
    const otro = async () => { throw Object.assign(new Error('no existe'), { code: 'ENOENT' }) }
    await expect(renombrarConReintentos('a', 'b', otro as never)).rejects.toThrow('no existe')
  })
})

it('la respuesta local cita oraciones completas, no subtítulos sueltos', () => {
  const fr = fragmentar([{ nombre: 'doc', texto: 'Organelos principales\nLa membrana plasmática rodea a la célula y controla el paso de sustancias.' }])
  const r = responderLocal(fr, '¿Cuáles son los organelos principales?')
  expect(r.texto).toContain('membrana plasmática')
})

it('responde preguntas generales con un resumen aunque no compartan palabras con el texto', () => {
  const fr = fragmentar([{ nombre: 'java.txt', texto: 'Un hilo es la unidad mínima de ejecución dentro de un proceso. Los hilos comparten memoria y por eso necesitan sincronización.' }])
  const r = responderLocal(fr, '¿Cuáles son las ideas principales?')
  expect(r.texto).toMatch(/^En general/)
  expect(r.texto).toContain('hilo')
  expect(r.fuentes).toEqual(['java.txt'])
  expect(responderLocal(fr, '¿Qué dice sobre la mitocondria?').texto).toMatch(/No encontré/)
})

it('las preguntas solo generales van al panorama, aunque una palabra coincida con un subtítulo', () => {
  const fr = fragmentar([{ nombre: 'doc', texto: 'Organelos principales\nLa membrana plasmática rodea a la célula y controla el paso de sustancias. La mitocondria produce energía para la célula.' }])
  expect(responderLocal(fr, '¿Cuáles son las ideas principales?').texto).toMatch(/^En general/)
  expect(responderLocal(fr, 'Explícame la mitocondria con un ejemplo').texto).toMatch(/Mitocondria: produce energía/)
})

it('reconoce preguntas generales con acentos', async () => {
  const { esPreguntaGeneral } = await import('../src/main/ai/fuentes')
  expect(esPreguntaGeneral('Explícame el tema con un ejemplo')).toBe(true)
  expect(esPreguntaGeneral('¿Qué es un semáforo?')).toBe(false)
})
