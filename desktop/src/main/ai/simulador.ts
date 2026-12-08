/**
 * Simulador local: genera material sin Internet ni API key a partir del análisis de `analisis.ts`
 * (listas, definiciones, causas, cifras y, si no hay nada mejor, términos clave).
 * v2.2.1: preguntas redactadas como preguntas reales, distractores con la misma forma que la respuesta,
 * mapa e infografía con etiquetas limpias (sin «Elemento 1 de 3» ni oraciones cortadas).
 */
import type { Dificultad, EstiloPedagogico, Flashcard, Infografia, MapaMental, PresetEstudio, PreguntaExamen, Rama, Subrama, TipoReactivo } from '@shared/tipos'
import { justificacionDesdeTexto } from './fuentes'
import { MAXIMO_SUBRAMAS, NUMERO_OPCIONES, OPCIONES_VF, contarPalabras, mapaDesdeJson, infografiaDesdeJson } from '@shared/material'
import { normalizarPreset, repartirReactivos } from '@shared/preset'
import { conceptosClaveDe } from '@shared/evaluacion'
import {
  type Analisis, type Concepto, type FormaDefinicion, type TipoConcepto,
  analizarTexto, asegurarPunto, capitalizar, esAnaforica, esTecnico, ideaDe, mayusculaInicial, minusculaInicial, quitarPuntuacionFinal, recortarFrase
} from './analisis'

const CAUSAS_GENERICAS = ['Porque es el paso más rápido de completar.', 'Porque reemplaza a todas las demás etapas del proceso.',
  'Porque solo es un requisito administrativo sin impacto real.', 'Porque así se evita tener que documentar el trabajo.',
  'Porque elimina la necesidad de hacer pruebas.', 'Porque únicamente afecta la apariencia del resultado final.']
const GENERICAS: Record<FormaDefinicion, string[]> = {
  es: ['Una actividad opcional que se hace solo al final del proyecto.', 'Un elemento decorativo sin efecto en el resultado.',
    'Una herramienta exclusiva para el diseño visual.', 'Un trámite administrativo independiente del contenido.',
    'Un sinónimo informal que no tiene un significado técnico.'],
  hace: ['Solo cambia la apariencia de la interfaz.', 'Borra los datos temporales al cerrar el programa.',
    'Detiene todos los procesos del sistema.', 'Convierte el texto a mayúsculas.'],
  cuando: ['Cuando el programa termina sin errores.', 'Cuando el usuario cierra la aplicación.',
    'Cuando no hay datos que procesar.', 'Cuando se reinicia el equipo.'],
  permite: ['Permite cambiar solo la apariencia del resultado.', 'Permite omitir todas las validaciones.',
    'Permite trabajar sin ningún tipo de configuración.', 'Permite eliminar la documentación del proyecto.'],
  para: ['Para dar formato visual al documento.', 'Para reemplazar todas las demás etapas.',
    'Para registrar datos administrativos.', 'Para reducir el tamaño de los archivos.']
}
const COMODINES = ['Ninguna de las anteriores', 'Todas las anteriores', 'No se menciona en el documento']
const normalizar = (t: string) => t.trim().toLowerCase().replace(/[.\s]+$/, '')
const cabezas = (c: Concepto) => (c.items.length ? c.items.map((e) => e.cabeza) : c.elementos)

export class Simulador {
  constructor(private readonly azar: () => number = Math.random) {}

  readonly nombre = 'Simulador local'

  private mezclar<T>(lista: T[]): T[] {
    const c = [...lista]
    for (let i = c.length - 1; i > 0; i--) {
      const j = Math.floor(this.azar() * (i + 1))
      ;[c[i], c[j]] = [c[j], c[i]]
    }
    return c
  }

  // ---------------------------------------------------------------- API

  /** El preset cambia qué conceptos van primero y cómo se redactan las tarjetas. */
  generarFlashcards(texto: string, cantidad: number, preset?: Partial<PresetEstudio> | null): Flashcard[] {
    const p = normalizarPreset(preset)
    return priorizar(analizarTexto(texto).conceptos, p.estilo, p.dificultad).slice(0, Math.max(0, cantidad))
      .map((c) => tarjetaConEstilo(c, p.estilo))
  }

  /** Reparte la cantidad entre opción múltiple, verdadero/falso y respuesta abierta según el preset. */
  generarExamen(texto: string, cantidad: number, preset?: Partial<PresetEstudio> | null): PreguntaExamen[] {
    const p = normalizarPreset(preset)
    const a = analizarTexto(texto)
    const conceptos = priorizar(a.conceptos, p.estilo, p.dificultad).slice(0, Math.max(0, cantidad))
    const cupo = repartirReactivos(conceptos.length, p.reactivos)
    const rotacion = (['opcion', 'vf', 'abierta'] as TipoReactivo[]).filter((t) => cupo[t] > 0)
    let turno = 0
    return conceptos.map((c) => {
      // Se alternan los tipos (opción, V/F, abierta, opción…) hasta agotar el cupo de cada uno.
      let tipo = rotacion[turno % rotacion.length]
      for (let k = 0; k < rotacion.length && cupo[tipo] <= 0; k++) tipo = rotacion[++turno % rotacion.length]
      cupo[tipo]--
      turno++
      const pregunta = tipo === 'vf' ? this.preguntaVF(c, a, p.dificultad, texto)
        : tipo === 'abierta' ? this.preguntaAbierta(c, p.estilo)
          : this.preguntaOpcion(c, a, p.dificultad, texto)
      return pregunta ?? this.preguntaOpcion(c, a, p.dificultad, texto)
    })
  }

  calcularMaximo(texto: string): number {
    return analizarTexto(texto).conceptos.length
  }

  // ---------------------------------------------------------------- reactivos

  private preguntaOpcion(c: Concepto, a: Analisis, dificultad: Dificultad, texto: string): PreguntaExamen {
    let enunciado = c.pregunta
    let correcta = c.respuesta
    let falsos: string[]
    if (c.tipo === 'LISTA') {
      const lista = cabezas(c)
      const ajenos = this.ajenosA(c, a)
      const corta = lista.length <= 5 && lista.join(', ').length <= 170
      if (corta && (ajenos.length || lista.length >= 3)) {
        // Lista corta: la opción correcta es la lista completa; cada distractor cambia un elemento por otro del texto
        // (o, si el texto no tiene otros, deja fuera uno de los elementos).
        correcta = lista.join(', ')
        falsos = ajenos.length
          ? this.mezclar(ajenos).slice(0, 6).map((x, k) => {
            const copia = [...lista]
            copia[(k + Math.floor(this.azar() * copia.length)) % copia.length] = x
            return copia.join(', ')
          })
          : this.mezclar(lista.map((_, k) => lista.filter((__, j) => j !== k).join(', ')))
      } else if (ajenos.length >= NUMERO_OPCIONES - 1) {
        // Lista larga: se pregunta cuál elemento forma parte de ella (opciones cortas y legibles).
        enunciado = `¿Cuál de los siguientes forma parte de «${recortarFrase(c.tema, 70)}»?`
        correcta = lista[Math.floor(this.azar() * lista.length)]
        falsos = this.mezclar(ajenos)
      } else {
        correcta = recortarFrase(lista.join(', '), 160)
        falsos = []
      }
    } else falsos = this.distractores(c, a, dificultad)
    const opciones = this.mezclar([...completar(falsos, correcta), correcta])
    const p: PreguntaExamen = { enunciado, opciones, correcta: opciones.indexOf(correcta), seleccionada: -1 }
    const j = justificacionDesdeTexto(texto, p)
    if (j) p.justificacion = j
    return p
  }

  /** Afirmación verdadera con el dato de la fuente o falsa con un distractor; la justificación dice el dato real. */
  private preguntaVF(c: Concepto, a: Analisis, dificultad: Dificultad, texto: string): PreguntaExamen | null {
    let verdadera = this.azar() < 0.5
    let afirmacion: string | null
    let dato: string
    if (c.tipo === 'LISTA') {
      const lista = cabezas(c)
      const ajenos = this.ajenosA(c, a)
      if (!ajenos.length) verdadera = true
      const item = verdadera ? lista[Math.floor(this.azar() * lista.length)] : this.mezclar(ajenos)[0]
      afirmacion = `Según el texto, «${item}» forma parte de «${recortarFrase(c.tema, 70)}».`
      dato = lista.join(', ')
    } else {
      const falsos = this.distractores(c, a, dificultad)
      if (!falsos.length) verdadera = true
      afirmacion = afirmar(c, verdadera ? c.respuesta : falsos[0])
      dato = quitarPuntuacionFinal(c.respuesta)
    }
    if (!afirmacion) return null
    const base: PreguntaExamen = { enunciado: c.pregunta, opciones: [c.respuesta, '', '', ''], correcta: 0, seleccionada: -1 }
    const fuente = justificacionDesdeTexto(texto, base)
    return {
      tipo: 'vf', enunciado: afirmacion, opciones: [...OPCIONES_VF], correcta: verdadera ? 0 : 1, seleccionada: -1,
      justificacion: (verdadera ? 'Es verdadera: ' : `Es falsa: según la fuente, la respuesta correcta es «${dato}». `) +
        (fuente || (verdadera ? `la fuente lo dice así («${dato}»).` : '')).trim()
    }
  }

  private preguntaAbierta(c: Concepto, estilo: EstiloPedagogico): PreguntaExamen | null {
    const modelo = c.tipo === 'LISTA' ? `${c.tema}: ${cabezas(c).join(', ')}.` : asegurarPunto(c.respuesta)
    const conceptos = c.tipo === 'LISTA' ? cabezas(c).slice(0, 5)
      : c.tipo === 'NUMERO' || c.tipo === 'CLAVE' || c.tipo === 'ORDEN' ? [c.respuesta]
        : conceptosClaveDe(c.respuesta, 4)
    if (!conceptos.length) return null
    const enunciado = c.pregunta.startsWith('Completa:')
      ? `${c.pregunta} (escribe la palabra o el dato que falta y explica brevemente)`
      : estilo === 'feynman' ? `Explica con tus palabras, como a alguien que no conoce el tema: ${c.pregunta}`
        : estilo === 'casos' ? `${c.pregunta} Responde con un ejemplo de cómo se aplica.`
          : c.pregunta
    return { tipo: 'abierta', enunciado, opciones: [], correcta: -1, seleccionada: -1, respuestaModelo: modelo, conceptosClave: conceptos }
  }

  // ---------------------------------------------------------------- distractores

  /** Elementos de otras listas y términos definidos en el texto que no están en esta lista. */
  private ajenosA(c: Concepto, a: Analisis): string[] {
    const propios = new Set(cabezas(c).map(normalizar))
    const vistos = new Set<string>()
    const salida: string[] = []
    const candidatos = [
      ...a.conceptos.filter((x) => x.tipo === 'LISTA' && x !== c).flatMap((x) => x.items.map((e) => ({ x: e.cabeza, codigo: esCodigo(e) }))),
      ...a.conceptos.filter((x) => x.tipo === 'DEFINICION').map((x) => ({ x: x.tema, codigo: esTecnico(x.tema) }))
    ]
    const largo = cabezas(c).reduce((t, x) => t + x.length, 0) / Math.max(1, cabezas(c).length)
    const minuscula = cabezas(c).every((x) => /^\p{Ll}/u.test(x))
    for (const { x, codigo } of candidatos) {
      const n = normalizar(x)
      if (x.length <= 60 && !propios.has(n) && !vistos.has(n)) { vistos.add(n); salida.push(codigo ? x : minuscula ? minusculaInicial(x) : capitalizar(x)) }
    }
    // Primero los de largo parecido: así ninguna opción destaca por su tamaño.
    return salida.map((x, k) => ({ x, d: Math.abs(x.length - largo) / Math.max(8, largo) + k / 100 })).sort((a, b) => a.d - b.d).map((o) => o.x)
  }

  /**
   * Distractores con la misma forma que la respuesta. Introductorio: primero los genéricos (fáciles de descartar);
   * intermedio y avanzado: primero los de la propia fuente (más parecidos a la respuesta).
   */
  private distractores(c: Concepto, a: Analisis, dificultad: Dificultad = 'intermedio'): string[] {
    const facil = dificultad === 'introductorio'
    const orden = (propios: string[], comunes: string[]) => (facil ? [...comunes, ...propios] : [...propios, ...comunes])
    let candidatos: string[] = []
    switch (c.tipo) {
      case 'ORDEN': candidatos = this.mezclar(c.elementos); break
      case 'NUMERO': candidatos = this.variantesNumericas(c.respuesta, dificultad); break
      case 'CAUSA':
        candidatos = orden(this.mezclar(a.conceptos.filter((x) => x.tipo === 'CAUSA' && x !== c).map((x) => x.respuesta)), this.mezclar(CAUSAS_GENERICAS))
        break
      case 'DEFINICION': {
        const forma = c.forma ?? 'es'
        const compatible = (f?: FormaDefinicion) => (f ?? 'es') === forma || (forma === 'es' && f === 'hace') || (forma === 'hace' && f === 'es')
        const propios = a.conceptos.filter((x) => x.tipo === 'DEFINICION' && x !== c && compatible(x.forma)).map((x) => x.respuesta)
        candidatos = orden(this.mezclar(propios), this.mezclar(GENERICAS[forma]))
        break
      }
      default: candidatos = this.terminosParecidos(c.respuesta, c.oracion, a)
    }
    const usadas = new Set([normalizar(c.respuesta)])
    return candidatos.filter((x) => {
      const n = normalizar(x)
      if (!x?.trim() || usadas.has(n)) return false
      usadas.add(n)
      return true
    })
  }

  /** Para completar: otras palabras del texto con la misma forma (técnica o común, mayúscula, longitud parecida). */
  private terminosParecidos(correcta: string, oracion: string, a: Analisis): string[] {
    const tecnica = esTecnico(correcta)
    const mayuscula = /^\p{Lu}/u.test(correcta)
    const enOracion = oracion.toLowerCase()
    const raiz = correcta.toLowerCase().slice(0, 5)
    const parecidas = a.vocabulario.filter((p) => !enOracion.includes(p.toLowerCase()) && !p.toLowerCase().startsWith(raiz))
    const puntaje = (p: string) => (esTecnico(p) === tecnica ? 0 : 3) + (/^\p{Lu}/u.test(p) === mayuscula ? 0 : 2) + Math.abs(p.length - correcta.length) / 3
    return parecidas.map((p, k) => ({ p, s: puntaje(p) + k / 50 })).sort((x, y) => x.s - y.s).slice(0, 8).map((x) => x.p)
  }

  private variantesNumericas(correcta: string, dificultad: Dificultad = 'intermedio'): string[] {
    const porcentaje = correcta.endsWith('%')
    const limpio = correcta.replace('%', '').replace(',', '.')
    const valor = Number(limpio)
    if (!Number.isFinite(valor)) return []
    const entero = Number.isInteger(valor) && !limpio.includes('.')
    // Avanzado: cifras cercanas a la real; introductorio: muy alejadas.
    const factores = dificultad === 'avanzado' ? [1.1, 0.9, 1.25, 0.8, 1.5] : dificultad === 'introductorio' ? [10, 0.1, 5, 0.25, 3] : [2, 0.5, 10, 1.5, 0.25, 3]
    return this.mezclar(factores).map((f) => {
      const v = valor === 0 ? f * 5 : valor * f
      const t = entero ? String(Math.max(1, Math.round(v))) : v.toFixed(1)
      return porcentaje && Number(t) > 100 ? '' : porcentaje ? `${t}%` : t
    }).filter(Boolean)
  }

  // ---------------------------------------------------------------- mapa e infografía

  generarMapaMental(fuente: string): MapaMental {
    const a = analizarTexto(fuente)
    const titulo = a.titulo ? quitarPuntuacionFinal(a.titulo) : 'Ideas principales del documento'
    const ramas: Rama[] = []
    for (const c of a.conceptos.filter((x) => x.tipo === 'LISTA').slice(0, 3)) {
      ramas.push({ titulo: recortarFrase(c.tema, 75), subramas: c.items.slice(0, MAXIMO_SUBRAMAS).map((e) => ({ titulo: recortarFrase(capitalizar(e.cabeza, esCodigo(e)), 70), detalle: e.detalle })) })
    }
    const grupo = (tipo: TipoConcepto, nombre: string, sub: (c: Concepto) => Subrama) => {
      const subramas = a.conceptos.filter((c) => c.tipo === tipo).slice(0, MAXIMO_SUBRAMAS).map(sub)
      if (subramas.length && ramas.length < 6) ramas.push({ titulo: nombre, subramas })
    }
    grupo('DEFINICION', 'Conceptos clave', (c) => ({ titulo: recortarFrase(c.tema, 60), detalle: c.respuesta }))
    grupo('CAUSA', 'Causas y efectos', (c) => ({ titulo: recortarFrase(c.tema, 60), detalle: c.respuesta }))
    grupo('NUMERO', 'Datos y cifras', (c) => ({ titulo: valorConUnidad(c), detalle: asegurarPunto(c.oracion) }))
    if (ramas.length < 2) grupo('CLAVE', 'Términos importantes', (c) => ({ titulo: mayusculaInicial(c.respuesta), detalle: asegurarPunto(c.oracion) }))
    if (!ramas.length) throw new Error('No se encontraron conceptos suficientes para el mapa mental. Prueba con un texto más largo o con oraciones completas.')
    return mapaDesdeJson({ titulo, ramas })
  }

  generarInfografia(fuente: string): Infografia {
    const a = analizarTexto(fuente)
    const titulo = a.titulo ? quitarPuntuacionFinal(a.titulo) : 'Ideas principales del documento'
    const datos = a.conceptos.filter((c) => c.tipo === 'NUMERO').slice(0, 4)
      .map((c) => ({ valor: valorConUnidad(c), etiqueta: etiquetaDato(c) }))
    const secciones: { titulo: string; puntos: string[] }[] = []
    for (const c of a.conceptos.filter((x) => x.tipo === 'LISTA').slice(0, 3)) {
      secciones.push({ titulo: recortarFrase(c.tema, 70), puntos: c.items.map((e) => (e.detalle ? `${capitalizar(e.cabeza, esCodigo(e))}: ${minusculaInicial(e.detalle)}` : asegurarPunto(capitalizar(e.texto)))) })
    }
    const grupo = (tipo: TipoConcepto, nombre: string) => {
      const puntos = a.conceptos.filter((c) => c.tipo === tipo).slice(0, 4).map((c) => ideaDe(c) ?? asegurarPunto(c.oracion))
      if (puntos.length && secciones.length < 5) secciones.push({ titulo: nombre, puntos })
    }
    grupo('DEFINICION', 'Conceptos clave')
    grupo('CAUSA', 'Causas y efectos')
    if (secciones.length < 2) {
      const puntos = a.conceptos.filter((c) => c.tipo === 'CLAVE').slice(0, 4).map((c) => asegurarPunto(c.oracion))
      if (puntos.length) secciones.push({ titulo: 'Ideas importantes', puntos })
    }
    if (!secciones.length) throw new Error('No se encontraron conceptos suficientes para la infografía. Prueba con un texto más largo o con oraciones completas.')
    if (datos.length < 2) {
      const definidos = a.conceptos.filter((c) => c.tipo === 'DEFINICION').length
      const listas = a.conceptos.filter((c) => c.tipo === 'LISTA').length
      const extra = [
        { valor: String(contarPalabras(fuente)), etiqueta: 'palabras en el documento' },
        definidos ? { valor: String(definidos), etiqueta: definidos === 1 ? 'concepto definido' : 'conceptos definidos' } : null,
        listas ? { valor: String(listas), etiqueta: listas === 1 ? 'lista o clasificación' : 'listas y clasificaciones' } : null,
        { valor: String(a.conceptos.length), etiqueta: 'ideas para estudiar' }
      ].filter((x): x is { valor: string; etiqueta: string } => !!x)
      for (const d of extra) if (datos.length < 3) datos.push(d)
    }
    return infografiaDesdeJson({ titulo, subtitulo: subtituloDe(a), datosClave: datos, secciones, conclusion: conclusionDe(a) })
  }
}

/** Rellena con comodines solo si no hubo suficientes distractores reales. */
function completar(falsos: string[], correcta: string): string[] {
  const usadas = new Set([normalizar(correcta)])
  const salida: string[] = []
  for (const x of [...falsos, ...COMODINES]) {
    if (salida.length === NUMERO_OPCIONES - 1) break
    const n = normalizar(x)
    if (x.trim() && !usadas.has(n)) { usadas.add(n); salida.push(x) }
  }
  return salida
}

// ------------------------------------------------------------------ preset en el simulador

const PESO_ESTILO: Record<EstiloPedagogico, Partial<Record<TipoConcepto, number>>> = {
  equilibrado: { DEFINICION: 0, LISTA: 0, CAUSA: 0, NUMERO: 1, CLAVE: 2, ORDEN: 3 },
  memorizacion: { DEFINICION: 0, LISTA: 0, NUMERO: 1, CLAVE: 1, ORDEN: 2, CAUSA: 3 },
  casos: { CAUSA: 0, DEFINICION: 1, LISTA: 2, NUMERO: 3, ORDEN: 3, CLAVE: 4 },
  feynman: { DEFINICION: 0, CAUSA: 0, LISTA: 1, NUMERO: 2, CLAVE: 3, ORDEN: 3 }
}
const PESO_DIFICULTAD: Record<Dificultad, Partial<Record<TipoConcepto, number>>> = {
  introductorio: { DEFINICION: -1, LISTA: -1, ORDEN: 3 },
  intermedio: {},
  avanzado: { CAUSA: -1, ORDEN: -1, NUMERO: -1, CLAVE: 2 }
}

/** Ordena los conceptos según el estilo y la dificultad, sin perder el orden del texto entre iguales. */
function priorizar(conceptos: Concepto[], estilo: EstiloPedagogico, dificultad: Dificultad): Concepto[] {
  const peso = (c: Concepto) => (PESO_ESTILO[estilo][c.tipo] ?? 0) + (PESO_DIFICULTAD[dificultad][c.tipo] ?? 0)
  return conceptos.map((c, i) => ({ c, i, p: peso(c) })).sort((a, b) => a.p - b.p || a.i - b.i).map((x) => x.c)
}

function tarjetaConEstilo(c: Concepto, estilo: EstiloPedagogico): Flashcard {
  const explicable = c.tipo === 'DEFINICION' || c.tipo === 'CAUSA' || c.tipo === 'LISTA'
  if (estilo === 'feynman' && explicable) {
    return {
      pregunta: `Explica con tus palabras, como a alguien que no conoce el tema: ${c.pregunta}`,
      respuesta: c.tipo === 'LISTA' ? `En pocas palabras, son ${c.items.length || c.elementos.length}:\n${c.respuesta}` : `En palabras simples: ${minusculaInicial(c.respuesta)}`
    }
  }
  if (estilo === 'casos' && explicable) {
    const tema = c.tema ? `«${recortarFrase(c.tema, 60)}»` : 'este concepto'
    return {
      pregunta: `Caso práctico: en un proyecto real tienes que aplicar ${tema}. ${c.pregunta}`,
      respuesta: `${c.respuesta}\nAplícalo: identifica en el caso dónde ocurre y actúa en consecuencia.`
    }
  }
  return { pregunta: c.pregunta, respuesta: c.respuesta }
}

/** Convierte un concepto en una afirmación con el valor dado (verdadero o distractor). */
function afirmar(c: Concepto, valor: string): string | null {
  const v = quitarPuntuacionFinal(valor)
  if (!v) return null
  switch (c.tipo) {
    case 'NUMERO':
    case 'CLAVE':
      return c.pregunta.includes('____') ? asegurarPunto(c.pregunta.replace(/^Completa:\s*/, '').replace('____', v)) : null
    case 'DEFINICION':
      return c.sujeto ? asegurarPunto(`${c.sujeto} ${c.enlace ? `${c.enlace} ` : ''}${minusculaInicial(v)}`) : `${c.tema}: ${minusculaInicial(v)}.`
    case 'CAUSA':
      return asegurarPunto(`${c.tema} ${minusculaInicial(v)}`)
    case 'ORDEN': {
      const m = /^En «(.+)», ¿qué va en el paso (\d+)\?$/.exec(c.pregunta)
      return m ? `En «${m[1]}», el paso ${m[2]} es «${v}».` : null
    }
    default:
      return null
  }
}

// ------------------------------------------------------------------ ayudas para mapa e infografía

const UNIDAD = /^\s*(%|veces|años|meses|días|horas|minutos|segundos|milisegundos|ms|MB|GB|KB|kB|TB|px|hilos|núcleos|usuarios|personas|pasos|etapas|estados|páginas|palabras|elementos|millones|mil|kilómetros|metros|km|kg|gramos|grados|°C)(?![\p{L}])/u
const ABREVIATURA: Record<string, string> = { milisegundos: 'ms', segundos: 's', minutos: 'min', kilómetros: 'km', metros: 'm', gramos: 'g' }
/** Un identificador de código (cabeza de una sola palabra con explicación aparte), p. ej. «process». */
const esCodigo = (e: { cabeza: string; detalle: string }) => !!e.detalle && !e.cabeza.includes(' ')

/** «100 veces», «40%», «5 MB»: la cifra con su unidad si cabe en la tarjeta. */
function valorConUnidad(c: Concepto): string {
  const i = c.oracion.indexOf(c.respuesta.replace('%', ''))
  if (c.respuesta.endsWith('%') || i < 0) return c.respuesta
  const u = UNIDAD.exec(c.oracion.slice(i + c.respuesta.length))
  const unidad = u ? (`${c.respuesta} ${u[1]}`.length > 14 ? ABREVIATURA[u[1]] ?? u[1] : u[1]) : ''
  const v = unidad ? `${c.respuesta} ${unidad}`.replace(' %', '%') : c.respuesta
  return v.length <= 14 ? v : c.respuesta
}

/** Etiqueta del dato: la oración (sin «Según X,» al inicio), cortada en un límite de palabra. */
function etiquetaDato(c: Concepto): string {
  const o = c.oracion.replace(/^(según|de acuerdo con|para)\s+[^,]{2,40},\s*/iu, '')
  return recortarFrase(quitarPuntuacionFinal(mayusculaInicial(o)), 88)
}

function subtituloDe(a: Analisis): string {
  const primera = a.prosa.find((o) => !esAnaforica(o) && contarPalabras(o) >= 6 && !/^Completa/.test(o))
  return primera ? recortarFrase(asegurarPunto(primera), 140) : 'Síntesis visual generada sin conexión a partir del documento'
}

const CIERRE = /^(por eso|por ello|por lo tanto|en resumen|en conclusión|en definitiva|en síntesis|finalmente|así,)|se recomienda|es recomendable|conviene|es importante/i
function conclusionDe(a: Analisis): string {
  const cierre = [...a.prosa].reverse().find((o) => CIERRE.test(o) && o.length <= 280)
  if (cierre) return asegurarPunto(cierre)
  const ideas = a.conceptos.filter((c) => c.tipo === 'DEFINICION' || c.tipo === 'LISTA').map((c) => recortarFrase(minusculaInicial(c.tema), 70)).slice(0, 3)
  if (ideas.length >= 2) return `Para repasar: ${ideas.slice(0, -1).join(', ')} y ${ideas[ideas.length - 1]}.`
  return `El documento desarrolla ${a.conceptos.length} ideas principales que conviene repasar.`
}
