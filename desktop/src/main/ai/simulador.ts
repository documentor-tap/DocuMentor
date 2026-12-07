/**
 * Simulador local (porta SimuladorIA de la v1.2): genera material sin Internet ni API key
 * a partir de reglas sobre el texto (listas, definiciones, causas, cifras y palabras clave).
 */
import type { Dificultad, EstiloPedagogico, Flashcard, Infografia, MapaMental, PresetEstudio, PreguntaExamen, Rama, Subrama, TipoReactivo } from '@shared/tipos'
import { justificacionDesdeTexto } from './fuentes'
import { MAXIMO_ABSOLUTO, MAXIMO_SUBRAMAS, NUMERO_OPCIONES, OPCIONES_VF, contarPalabras, mapaDesdeJson, infografiaDesdeJson } from '@shared/material'
import { normalizarPreset, repartirReactivos } from '@shared/preset'
import { conceptosClaveDe } from '@shared/evaluacion'

type TipoConcepto = 'LISTA' | 'ORDEN' | 'CAUSA' | 'DEFINICION' | 'NUMERO' | 'CLAVE'

interface Concepto {
  tipo: TipoConcepto
  pregunta: string
  respuesta: string
  elementos: string[]
  tema: string
}

interface Analisis { conceptos: Concepto[]; vocabulario: string[] }

const LONGITUD_MINIMA = 20
const LONGITUD_MAXIMA = 400
const ELEMENTO_LISTA = /^\s*(?:\d{1,2}\s*[.)\-]|[a-zA-Z][.)]|[-•*·▪●–])\s+(.+)$/u
const INTRO_LISTA = /^(.+?)\s+(consta de|se compone de|está formad[oa] por|incluye|comprende|tiene|se divide en|abarca|son)(?:\s+(.*?))?\s*:$/iu
const DEFINICION = /^(.{3,70}?)\s+(se define como|consiste en|se refiere a|es|son)\s+(.{8,})$/iu
const NUMERO = /(?<![\p{L}\d])(\d+(?:[.,]\d+)?)(\s*%)?(?![\p{L}\d])/u
const PALABRA = /\p{L}{6,}/gu
const DIVISOR = /(?<=[.!?…])\s+|\n+/u

const PALABRAS_VACIAS = new Set(['también', 'además', 'porque', 'durante', 'mientras', 'siempre', 'través', 'cuando', 'debido',
  'pueden', 'embargo', 'existen', 'tienen', 'dentro', 'contra', 'aunque', 'nuestro', 'nuestra', 'entonces', 'después',
  'cualquier', 'algunos', 'algunas', 'muchos', 'muchas', 'general', 'importante', 'diferentes', 'mediante', 'permite',
  'permiten', 'manera', 'nuestros', 'aquellos', 'aquellas', 'estos', 'estas', 'siguiente', 'siguientes', 'ejemplo',
  'respecto', 'acerca', 'solamente', 'únicamente', 'realizar', 'primero', 'segundo', 'tercero', 'cuarto', 'principales',
  'principal', 'etapa', 'etapas', 'partir', 'cuales', 'cuáles', 'parte', 'veces', 'puede'])
const SUJETOS_INVALIDOS = new Set(['esto', 'eso', 'esta', 'este', 'ello', 'lo', 'que', 'aquí', 'así', 'también', 'ahora', 'hoy', 'no'])
const CAUSAS_GENERICAS = ['Porque es el paso más rápido de completar.', 'Porque reemplaza todas las demás etapas del proceso.',
  'Porque solo es un requisito administrativo sin impacto real.', 'Porque define el lenguaje de programación a usar.',
  'Porque elimina la necesidad de realizar pruebas.', 'Porque únicamente afecta la apariencia del resultado final.']
const DEFINICIONES_GENERICAS = ['Una actividad opcional que se realiza solo al final del proyecto.',
  'Un elemento decorativo sin impacto en el resultado.', 'Una herramienta exclusiva para el diseño visual.',
  'Un trámite administrativo independiente del contenido.']
const ELEMENTOS_FICTICIOS = ['Implementación del código', 'Despliegue en producción', 'Diseño de la interfaz',
  'Gestión de riesgos', 'Pruebas de aceptación', 'Documentación técnica', 'Planificación del presupuesto', 'Capacitación de usuarios']
const OPCIONES_COMODIN = ['Ninguna de las anteriores', 'Todas las anteriores', 'No se menciona en el documento']

// ------------------------------------------------------------------ utilidades de texto

const limpiarElemento = (e: string) => e.trim().replace(/[.;,]+$/, '').trim()
const quitarPuntuacionFinal = (t: string) => t.trim().replace(/[\s.,;:!?…]+$/u, '')
const asegurarPunto = (t: string) => { const s = t.trim(); return !s || '.!?…'.includes(s[s.length - 1]) ? s : s + '.' }
const mayusculaInicial = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t)
const minusculaInicial = (t: string) => (t.length < 2 || (t[1] === t[1].toUpperCase() && t[1] !== t[1].toLowerCase()) ? t : t[0].toLowerCase() + t.slice(1))
const normalizar = (t: string) => t.trim().toLowerCase().replace(/[.\s]+$/, '')
const escaparRegex = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

  /** v2.2: el preset cambia qué conceptos van primero y cómo se redactan las tarjetas. */
  generarFlashcards(texto: string, cantidad: number, preset?: Partial<PresetEstudio> | null): Flashcard[] {
    const p = normalizarPreset(preset)
    return priorizar(this.analizar(texto).conceptos, p.estilo, p.dificultad).slice(0, Math.max(0, cantidad))
      .map((c) => tarjetaConEstilo(c, p.estilo))
  }

  /** v2.2: reparte la cantidad entre opción múltiple, verdadero/falso y respuesta abierta según el preset. */
  generarExamen(texto: string, cantidad: number, preset?: Partial<PresetEstudio> | null): PreguntaExamen[] {
    const p = normalizarPreset(preset)
    const a = this.analizar(texto)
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

  private preguntaOpcion(c: Concepto, a: Analisis, dificultad: Dificultad, texto: string): PreguntaExamen {
    const correcta = c.tipo === 'LISTA' ? c.elementos.join(', ') : c.respuesta
    const opciones = this.mezclar([...this.distractores(c, correcta, a, dificultad), correcta])
    const p: PreguntaExamen = { enunciado: c.pregunta, opciones, correcta: opciones.indexOf(correcta), seleccionada: -1 }
    const j = justificacionDesdeTexto(texto, p)
    if (j) p.justificacion = j
    return p
  }

  /** Afirmación verdadera con el dato de la fuente o falsa con un distractor; la justificación dice el dato real. */
  private preguntaVF(c: Concepto, a: Analisis, dificultad: Dificultad, texto: string): PreguntaExamen | null {
    const correcta = c.tipo === 'LISTA' ? c.elementos.join(', ') : c.respuesta
    const falsos = this.distractores(c, correcta, a, dificultad).filter((d) => !OPCIONES_COMODIN.includes(d))
    const verdadera = !falsos.length || this.azar() < 0.5
    const afirmacion = afirmar(c, verdadera ? correcta : falsos[0])
    if (!afirmacion) return null
    const base: PreguntaExamen = { enunciado: c.pregunta, opciones: [correcta, '', '', ''], correcta: 0, seleccionada: -1 }
    const fuente = justificacionDesdeTexto(texto, base)
    const dato = c.tipo === 'LISTA' ? c.elementos.join(', ') : quitarPuntuacionFinal(correcta)
    return {
      tipo: 'vf', enunciado: afirmacion, opciones: [...OPCIONES_VF], correcta: verdadera ? 0 : 1, seleccionada: -1,
      justificacion: (verdadera ? 'Es verdadera: ' : `Es falsa: según la fuente, la respuesta correcta es «${dato}». `) +
        (fuente || (verdadera ? `la fuente lo dice así («${dato}»).` : '')).trim()
    }
  }

  private preguntaAbierta(c: Concepto, estilo: EstiloPedagogico): PreguntaExamen | null {
    const modelo = c.tipo === 'LISTA' ? `${c.tema}: ${c.elementos.join(', ')}.` : asegurarPunto(c.respuesta)
    const conceptos = c.tipo === 'LISTA' ? c.elementos.slice(0, 5)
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

  calcularMaximo(texto: string): number {
    return this.analizar(texto).conceptos.length
  }

  generarMapaMental(fuente: string): MapaMental {
    const a = this.analizar(fuente)
    const titulo = tituloDe(fuente)
    const ramas: Rama[] = []
    const grupos = new Map<TipoConcepto, Subrama[]>()
    for (const c of a.conceptos) {
      if (esElTitulo(c, titulo)) continue
      if (c.tipo === 'LISTA') {
        if (ramas.length < 3) {
          ramas.push({ titulo: temaCorto(c.tema), subramas: c.elementos.map((e, i) => ({ titulo: e, detalle: `Elemento ${i + 1} de ${c.elementos.length}.` })) })
        }
        continue
      }
      if (c.tipo === 'ORDEN') continue
      const g = grupos.get(c.tipo) ?? []
      grupos.set(c.tipo, g)
      if (g.length < MAXIMO_SUBRAMAS - 1) g.push(subramaDe(c))
    }
    for (const [tipo, subramas] of grupos) {
      if (ramas.length >= 6) break
      ramas.push({ titulo: nombreGrupo(tipo), subramas })
    }
    if (!ramas.length) throw new Error('No se encontraron conceptos suficientes para el mapa mental. Prueba con un texto más largo o con oraciones completas.')
    return mapaDesdeJson({ titulo, ramas })
  }

  generarInfografia(fuente: string): Infografia {
    const a = this.analizar(fuente)
    const titulo = tituloDe(fuente)
    const datos: { valor: string; etiqueta: string }[] = []
    const secciones: { titulo: string; puntos: string[] }[] = []
    const grupos = new Map<TipoConcepto, string[]>()
    for (const c of a.conceptos) {
      if (esElTitulo(c, titulo)) continue
      if (c.tipo === 'NUMERO') {
        if (datos.length < 4) datos.push({ valor: c.respuesta, etiqueta: etiquetaDato(c) })
      } else if (c.tipo === 'LISTA') {
        if (secciones.length < 3) secciones.push({ titulo: temaCorto(c.tema), puntos: c.elementos })
      } else if (c.tipo === 'DEFINICION' || c.tipo === 'CAUSA' || c.tipo === 'CLAVE') {
        const g = grupos.get(c.tipo) ?? []
        grupos.set(c.tipo, g)
        if (g.length < 4) g.push(puntoDe(c))
      }
    }
    for (const [tipo, puntos] of grupos) if (secciones.length < 4) secciones.push({ titulo: nombreGrupo(tipo), puntos })
    if (!secciones.length) throw new Error('No se encontraron conceptos suficientes para la infografía. Prueba con un texto más largo o con oraciones completas.')
    if (datos.length < 2) {
      datos.push({ valor: String(contarPalabras(fuente)), etiqueta: 'palabras analizadas' })
      datos.push({ valor: String(a.conceptos.length), etiqueta: 'conceptos detectados' })
    }
    return infografiaDesdeJson({
      titulo, subtitulo: 'Síntesis visual generada sin conexión a partir del documento',
      datosClave: datos, secciones, conclusion: conclusionDe(fuente, a.conceptos.length)
    })
  }

  // ---------------------------------------------------------------- análisis

  private analizar(texto: string): Analisis {
    const analisis: Analisis = { conceptos: [], vocabulario: [] }
    if (!texto?.trim()) return analisis
    const principales: Concepto[] = []
    const secundarios: Concepto[] = []
    const vocabulario = new Set<string>()
    const lineas = texto.replace(/\r\n?/g, '\n').split('\n')
    let prosa = ''
    let i = 0
    while (i < lineas.length) {
      const linea = lineas[i].trim()
      if (linea.endsWith(':')) {
        const elementos: string[] = []
        let j = i + 1
        while (j < lineas.length) {
          const m = ELEMENTO_LISTA.exec(lineas[j])
          if (!m) break
          elementos.push(limpiarElemento(m[1]))
          j++
        }
        if (elementos.length >= 2) {
          this.procesarProsa(prosa, principales, vocabulario)
          prosa = ''
          this.conceptosLista(linea, elementos, principales, secundarios)
          i = j
          continue
        }
      }
      const vineta = ELEMENTO_LISTA.exec(linea)
      prosa += (vineta ? asegurarPunto(vineta[1].trim()) : linea) + (linea ? ' ' : '\n')
      i++
    }
    this.procesarProsa(prosa, principales, vocabulario)
    const vistas = new Set<string>()
    for (const c of [...principales, ...secundarios]) {
      if (analisis.conceptos.length >= MAXIMO_ABSOLUTO) break
      if (!vistas.has(c.pregunta.toLowerCase())) {
        vistas.add(c.pregunta.toLowerCase())
        analisis.conceptos.push(c)
      }
    }
    analisis.vocabulario = [...vocabulario]
    return analisis
  }

  private conceptosLista(intro: string, elementos: string[], principales: Concepto[], secundarios: Concepto[]): void {
    const introSin = intro.slice(0, -1).trim()
    const m = INTRO_LISTA.exec(intro)
    let pregunta: string
    if (m) {
      const sujeto = minusculaInicial(m[1].trim())
      const verbo = m[2].toLowerCase()
      const objeto = (m[3] ?? '').trim()
      let base: string
      switch (verbo) {
        case 'consta de': base = `¿De qué consta ${sujeto}?`; break
        case 'se compone de': base = `¿De qué se compone ${sujeto}?`; break
        case 'se divide en': base = `¿En qué se divide ${sujeto}?`; break
        case 'son': base = `¿Cuáles son ${sujeto}?`; break
        default: base = verbo.startsWith('está formad') ? `¿Qué elementos forman ${sujeto}?` : `¿Qué ${verbo} ${sujeto}?`
      }
      pregunta = objeto ? `${base} (${objeto})` : base
    } else pregunta = `Enumera los elementos de: «${introSin}»`
    const respuesta = elementos.map((e, k) => `${k + 1}. ${e}.`).join('\n')
    principales.push({ tipo: 'LISTA', pregunta, respuesta, elementos, tema: mayusculaInicial(m ? m[1].trim() : introSin) })
    elementos.forEach((e, k) => secundarios.push({
      tipo: 'ORDEN', pregunta: `En la lista «${introSin}», ¿qué elemento ocupa la posición ${k + 1}?`, respuesta: e, elementos, tema: ''
    }))
  }

  private procesarProsa(prosa: string, conceptos: Concepto[], vocabulario: Set<string>): void {
    if (!prosa.trim()) return
    for (const fragmento of prosa.split(DIVISOR)) {
      const oracion = fragmento.trim()
      for (const p of oracion.match(PALABRA) ?? []) if (!PALABRAS_VACIAS.has(p.toLowerCase())) vocabulario.add(p)
      if (oracion.length >= LONGITUD_MINIMA && oracion.length <= LONGITUD_MAXIMA) this.conceptosOracion(oracion, conceptos)
    }
  }

  private conceptosOracion(oracion: string, conceptos: Concepto[]): void {
    let generada = false
    const iPorque = oracion.toLowerCase().indexOf(' porque ')
    if (iPorque > 8) {
      const sujeto = quitarPuntuacionFinal(oracion.slice(0, iPorque))
      const razon = oracion.slice(iPorque + 8).trim()
      if (contarPalabras(sujeto) <= 14 && razon.length > 5) {
        conceptos.push({ tipo: 'CAUSA', pregunta: `¿Por qué ${minusculaInicial(sujeto)}?`, respuesta: `Porque ${asegurarPunto(razon)}`, elementos: [], tema: mayusculaInicial(sujeto) })
        generada = true
      }
    }
    if (!generada) {
      const m = DEFINICION.exec(quitarPuntuacionFinal(oracion))
      if (m) {
        const sujeto = m[1].trim()
        const verbo = m[2].toLowerCase()
        const predicado = m[3].trim()
        const primera = sujeto.split(/\s+/)[0].toLowerCase()
        if (contarPalabras(sujeto) <= 7 && !sujeto.includes(',') && contarPalabras(predicado) >= 3 && !SUJETOS_INVALIDOS.has(primera)) {
          const s = minusculaInicial(sujeto)
          const pregunta = verbo === 'consiste en' ? `¿En qué consiste ${s}?`
            : verbo === 'se define como' ? `¿Cómo se define ${s}?`
              : verbo === 'se refiere a' ? `¿A qué se refiere ${s}?`
                : verbo === 'son' ? `¿Qué son ${s}?` : `¿Qué es ${s}?`
          conceptos.push({ tipo: 'DEFINICION', pregunta, respuesta: asegurarPunto(mayusculaInicial(predicado)), elementos: [], tema: mayusculaInicial(sujeto) })
          generada = true
        }
      }
    }
    const n = NUMERO.exec(oracion)
    if (n) {
      const valor = n[1] + (n[2] ? '%' : '')
      const huecos = oracion.slice(0, n.index) + '____' + oracion.slice(n.index + n[0].length)
      conceptos.push({ tipo: 'NUMERO', pregunta: `Completa: ${huecos}`, respuesta: valor, elementos: [], tema: oracion })
      generada = true
    }
    if (!generada) {
      let clave: string | null = null
      for (const p of oracion.match(PALABRA) ?? []) {
        if (!PALABRAS_VACIAS.has(p.toLowerCase()) && (!clave || p.length > clave.length)) clave = p
      }
      if (clave) {
        const huecos = oracion.replace(new RegExp(`(?<!\\p{L})${escaparRegex(clave)}(?!\\p{L})`, 'u'), '____')
        conceptos.push({ tipo: 'CLAVE', pregunta: `Completa: ${huecos}`, respuesta: clave, elementos: [], tema: oracion })
      }
    }
  }

  // ---------------------------------------------------------------- distractores

  /**
   * Introductorio: primero los distractores genéricos (fáciles de descartar).
   * Intermedio y avanzado: primero los de la propia fuente (más parecidos a la respuesta).
   */
  private distractores(c: Concepto, correcta: string, a: Analisis, dificultad: Dificultad = 'intermedio'): string[] {
    const candidatos: string[] = []
    const facil = dificultad === 'introductorio'
    const delTipo = (t: TipoConcepto) => a.conceptos.filter((x) => x.tipo === t).map((x) => x.respuesta)
    const genericos = (propios: string[], comunes: string[]) => (facil ? [...comunes, ...propios] : [...propios, ...comunes])
    switch (c.tipo) {
      case 'ORDEN': candidatos.push(...this.mezclar(c.elementos)); break
      case 'LISTA':
        for (let k = 0; k < 8; k++) {
          const copia = [...c.elementos]
          copia[Math.floor(this.azar() * copia.length)] = this.elementoFicticio(copia, a)
          candidatos.push(copia.join(', '))
        }
        break
      case 'CAUSA': candidatos.push(...genericos(this.mezclar(delTipo('CAUSA')), this.mezclar(CAUSAS_GENERICAS))); break
      case 'NUMERO': candidatos.push(...this.variantesNumericas(correcta, dificultad)); break
      case 'DEFINICION': candidatos.push(...genericos(this.mezclar(delTipo('DEFINICION')), this.mezclar(DEFINICIONES_GENERICAS))); break
      default: candidatos.push(...this.mezclar(a.vocabulario))
    }
    candidatos.push(...OPCIONES_COMODIN)
    const usadas = new Set([normalizar(correcta)])
    const salida: string[] = []
    for (const cand of candidatos) {
      if (salida.length === NUMERO_OPCIONES - 1) break
      if (cand?.trim() && !usadas.has(normalizar(cand))) {
        usadas.add(normalizar(cand))
        salida.push(cand)
      }
    }
    return salida
  }

  private elementoFicticio(actuales: string[], a: Analisis): string {
    const pool = [...a.conceptos.filter((c) => c.tipo === 'LISTA' && c.elementos !== actuales).flatMap((c) => c.elementos), ...ELEMENTOS_FICTICIOS]
    return this.mezclar(pool).find((o) => !actuales.includes(o)) ?? ELEMENTOS_FICTICIOS[0]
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
      return porcentaje ? `${t}%` : t
    })
  }
}

// ------------------------------------------------------------------ v2.2 · preset en el simulador

const PESO_ESTILO: Record<EstiloPedagogico, Partial<Record<TipoConcepto, number>>> = {
  equilibrado: {},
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
      respuesta: c.tipo === 'LISTA' ? `En pocas palabras, son ${c.elementos.length}:\n${c.respuesta}` : `En palabras simples: ${minusculaInicial(c.respuesta)}`
    }
  }
  if (estilo === 'casos' && explicable) {
    const tema = c.tema ? `«${temaCorto(c.tema)}»` : 'este concepto'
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
      return `${temaCorto(c.tema)}: ${minusculaInicial(v)}.`
    case 'CAUSA':
      return `${temaCorto(c.tema)} ${minusculaInicial(v)}.`
    case 'LISTA':
      return `${temaCorto(c.tema)} incluye: ${v}.`
    case 'ORDEN': {
      const m = /^En la lista «(.+)», ¿qué elemento ocupa la posición (\d+)\?$/.exec(c.pregunta)
      return m ? `En la lista «${m[1]}», la posición ${m[2]} la ocupa «${v}».` : null
    }
  }
}

// ------------------------------------------------------------------ ayudas para mapa e infografía

function subramaDe(c: Concepto): Subrama {
  if (c.tipo === 'DEFINICION' || c.tipo === 'CAUSA') return { titulo: temaCorto(c.tema), detalle: c.respuesta }
  if (c.tipo === 'NUMERO') return { titulo: c.respuesta, detalle: oracionCompleta(c) }
  return { titulo: mayusculaInicial(c.respuesta), detalle: oracionCompleta(c) }
}
function puntoDe(c: Concepto): string {
  return c.tipo === 'DEFINICION' || c.tipo === 'CAUSA' ? `${temaCorto(c.tema)}: ${minusculaInicial(c.respuesta)}` : oracionCompleta(c)
}
const esElTitulo = (c: Concepto, titulo: string) => c.tipo === 'CLAVE' && quitarPuntuacionFinal(c.tema).toLowerCase() === titulo.toLowerCase()
function nombreGrupo(t: TipoConcepto): string {
  return t === 'DEFINICION' ? 'Conceptos clave' : t === 'CAUSA' ? 'Causas y efectos' : t === 'NUMERO' ? 'Datos y cifras' : 'Términos importantes'
}
const oracionCompleta = (c: Concepto) => (c.tema ? asegurarPunto(c.tema) : c.respuesta)
function etiquetaDato(c: Concepto): string {
  const o = quitarPuntuacionFinal(c.tema)
  return o.length > 85 ? o.slice(0, 84).trim() + '…' : o
}
function temaCorto(tema: string): string {
  const l = quitarPuntuacionFinal(tema)
  if (!l) return 'Ideas principales'
  return l.length > 60 ? l.slice(0, 59).trim() + '…' : l
}
function tituloDe(texto: string): string {
  for (const linea of texto.replace(/\r/g, '\n').split('\n')) {
    const l = linea.trim()
    if (!l) continue
    if (l.length <= 70 && contarPalabras(l) <= 10 && !l.endsWith(':')) return quitarPuntuacionFinal(l)
    break
  }
  return 'Ideas principales del documento'
}
function conclusionDe(texto: string, conceptos: number): string {
  for (const f of texto.split(DIVISOR)) {
    const o = f.trim()
    if (o.length >= LONGITUD_MINIMA && o.length <= 240 && contarPalabras(o) >= 6 && !o.endsWith(':') && !ELEMENTO_LISTA.test(o)) return asegurarPunto(o)
  }
  return `El documento desarrolla ${conceptos} conceptos principales que conviene repasar.`
}
