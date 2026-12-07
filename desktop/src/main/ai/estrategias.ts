/**
 * v2.2 · Estrategias de prompts (patrón Strategy).
 *
 * Cada estilo pedagógico es una estrategia que decide CÓMO se pide el material a la IA; la dificultad
 * es un modificador que se combina con cualquier estilo. agente.ts (material) y evaluador.ts (respuestas abiertas) no arman prompts
 * a mano: piden el prompt a la estrategia del preset.
 *
 *   const e = estrategiaDe(preset)
 *   completar(cfg, modelo, e.sistema(), e.prompt(tipo, texto, cantidad, pdfs), …)
 */
import type { Dificultad, EstiloPedagogico, PresetEstudio, ReferenciaContexto, TipoMaterial, TipoReactivo } from '@shared/tipos'
import { NOMBRE_DIFICULTAD, NOMBRE_ESTILO, normalizarPreset, repartirReactivos } from '@shared/preset'

const BASE_SISTEMA = 'Eres un tutor universitario experto en crear material de estudio en español. ' +
  'Te basas EXCLUSIVAMENTE en el texto y los documentos que te da el usuario; no inventes datos externos. ' +
  'Respondes SOLO con un objeto JSON válido, sin explicaciones, sin markdown y sin bloques ```.'

/** Contrato de una estrategia pedagógica. */
export interface EstrategiaPrompt {
  readonly estilo: EstiloPedagogico
  readonly dificultad: Dificultad
  readonly nombre: string
  /** Mensaje de sistema. */
  sistema(): string
  /** Mensaje de usuario para generar un tipo de material. */
  prompt(tipo: TipoMaterial, texto: string, cantidad: number, pdfs: ReferenciaContexto[]): string
  /** Mensaje de usuario para calificar una respuesta abierta. */
  promptEvaluacion(enunciado: string, respuestaModelo: string, conceptos: string[], respuestaAlumno: string): string
}

// ------------------------------------------------------------------ piezas comunes

export function describirFuente(texto: string, pdfs: ReferenciaContexto[]): string {
  if (!pdfs.length) return 'del TEXTO'
  const nombres = pdfs.map((p) => `«${p.nombre}»${p.paginas ? ` (solo páginas ${p.paginas.desde} a ${p.paginas.hasta})` : ''}`)
  const lista = `de los documentos PDF adjuntos (${nombres.join(', ')})`
  return texto.trim() ? `del TEXTO y ${lista}, que sirven como contexto adicional` : lista
}

const bloqueTexto = (texto: string) => (texto.trim() ? `\n\nTEXTO:\n"""\n${texto.trim()}\n"""` : '')

const DIFICULTAD: Record<Dificultad, string> = {
  introductorio: 'NIVEL INTRODUCTORIO: vocabulario sencillo, una sola idea por pregunta, conceptos centrales; ' +
    'en opción múltiple los distractores son claramente distintos de la respuesta.',
  intermedio: 'NIVEL INTERMEDIO: combina recordar con comprender relaciones entre conceptos; distractores plausibles.',
  avanzado: 'NIVEL AVANZADO: exige análisis, comparación y aplicación; incluye matices y excepciones de la fuente; ' +
    'en opción múltiple los distractores son muy parecidos a la respuesta y solo se descartan entendiendo el tema.'
}

const FORMATO_OPCION = '{"tipo":"opcion","enunciado":"...","opciones":["...","...","...","..."],"correcta":0,"justificacion":"..."}'
const FORMATO_VF = '{"tipo":"vf","enunciado":"afirmación completa","correcta":true,"justificacion":"..."}'
const FORMATO_ABIERTA = '{"tipo":"abierta","enunciado":"...","respuestaModelo":"...","conceptosClave":["...","..."]}'

function instruccionesExamen(cantidad: number, reactivos: readonly TipoReactivo[]): string {
  const r = repartirReactivos(cantidad, reactivos)
  const partes: string[] = []
  const formatos: string[] = []
  if (r.opcion) {
    partes.push(`${r.opcion} de OPCIÓN MÚLTIPLE (EXACTAMENTE 4 opciones distintas, solo una correcta; "correcta" es el índice 0 a 3)`)
    formatos.push(FORMATO_OPCION)
  }
  if (r.vf) {
    partes.push(`${r.vf} de VERDADERO O FALSO (el "enunciado" es una afirmación; "correcta" es true si es verdadera y false si es falsa; ` +
      'haz verdaderas y falsas en proporción parecida, y las falsas deben contradecir la fuente en un detalle concreto)')
    formatos.push(FORMATO_VF)
  }
  if (r.abierta) {
    partes.push(`${r.abierta} de RESPUESTA ABIERTA CORTA ("respuestaModelo" es la respuesta ideal en 1 a 3 oraciones; ` +
      '"conceptosClave" son de 2 a 5 palabras o frases cortas que una buena respuesta debe mencionar)')
    formatos.push(FORMATO_ABIERTA)
  }
  return `Crea EXACTAMENTE ${cantidad} preguntas distintas: ${partes.join('; ')}. ` +
    'En opción múltiple y verdadero/falso, "justificacion" explica en UNA oración, con base en la fuente, por qué la respuesta es correcta.\n' +
    `Formato EXACTO:\n{"preguntas":[${formatos.join(',')}]}`
}

// ------------------------------------------------------------------ estrategia base

/**
 * Estrategia «Equilibrado». Las demás heredan y solo cambian el enfoque de cada tipo de material.
 */
class EstrategiaEquilibrada implements EstrategiaPrompt {
  readonly estilo: EstiloPedagogico = 'equilibrado'
  constructor(readonly dificultad: Dificultad, protected readonly reactivos: readonly TipoReactivo[]) {}

  get nombre(): string {
    return `${NOMBRE_ESTILO[this.estilo]} · ${NOMBRE_DIFICULTAD[this.dificultad]}`
  }

  /** Enfoque pedagógico que se agrega al sistema (vacío en el estilo equilibrado). */
  protected enfoque(): string {
    return 'Equilibra preguntas de definición, de relación entre conceptos y de aplicación.'
  }

  /** Cómo deben ser las flashcards en este estilo. */
  protected flashcards(): string {
    return 'Preguntas claras y respuestas breves.'
  }

  /** Indicación extra para el examen en este estilo. */
  protected examen(): string {
    return 'Los distractores deben ser plausibles pero claramente incorrectos según la fuente.'
  }

  sistema(): string {
    return `${BASE_SISTEMA}\nESTILO: ${NOMBRE_ESTILO[this.estilo]}. ${this.enfoque()}\n${DIFICULTAD[this.dificultad]}`
  }

  prompt(tipo: TipoMaterial, texto: string, cantidad: number, pdfs: ReferenciaContexto[]): string {
    const fuente = describirFuente(texto, pdfs)
    const bloque = bloqueTexto(texto)
    switch (tipo) {
      case 'flashcards':
        return `Crea EXACTAMENTE ${cantidad} flashcards distintas que cubran los conceptos más importantes ${fuente}. ` +
          `${this.flashcards()}\nFormato EXACTO:\n{"flashcards":[{"pregunta":"...","respuesta":"..."}]}` + bloque
      case 'examen':
        return `Preguntas de examen ${fuente}. ${this.examen()}\n${instruccionesExamen(cantidad, this.reactivos)}` + bloque
      case 'mapa_mental':
        return `Crea un MAPA MENTAL ${fuente}. El "titulo" es el concepto central (máximo 6 palabras). Incluye de 3 a 6 ramas ` +
          'principales; cada rama tiene de 2 a 5 subramas. "detalle" es una explicación breve de una sola línea (máximo 20 palabras) ' +
          `basada en la fuente. ${this.mapa()}\nFormato EXACTO:\n{"titulo":"...","ramas":[{"titulo":"...","subramas":[{"titulo":"...","detalle":"..."}]}]}` + bloque
      default:
        return `Crea una INFOGRAFÍA ${fuente}. "subtitulo" resume el tema en una frase. "datosClave" tiene de 2 a 4 datos tomados ` +
          'de la fuente: "valor" es muy corto (por ejemplo "85%", "3 fases", "1998") y "etiqueta" explica el dato en pocas palabras. ' +
          '"secciones" tiene de 2 a 4 bloques (comparativas o pasos) con 2 a 4 puntos breves cada uno. "conclusion" es un resumen ' +
          'ejecutivo de una oración.\nFormato EXACTO:\n{"titulo":"...","subtitulo":"...","datosClave":[{"valor":"...","etiqueta":"..."}],' +
          '"secciones":[{"titulo":"...","puntos":["...","..."]}],"conclusion":"..."}' + bloque
    }
  }

  protected mapa(): string {
    return ''
  }

  promptEvaluacion(enunciado: string, respuestaModelo: string, conceptos: string[], respuestaAlumno: string): string {
    const exigencia = this.dificultad === 'introductorio'
      ? 'Sé comprensivo: basta con que la idea central sea correcta aunque falten detalles.'
      : this.dificultad === 'avanzado'
        ? 'Sé exigente: la respuesta debe ser precisa y mencionar los conceptos clave con sus relaciones.'
        : 'Valora que la idea sea correcta y que mencione los conceptos clave.'
    return 'Califica la respuesta de un estudiante a una pregunta abierta. ' + exigencia +
      ' "puntaje" es un entero de 0 a 100. "retroalimentacion" son 1 a 3 oraciones en español, dirigidas al estudiante (de tú), ' +
      'que digan qué hizo bien y qué le faltó. No reveles que eres una IA.\n' +
      'Formato EXACTO:\n{"puntaje":0,"retroalimentacion":"..."}\n\n' +
      `PREGUNTA: ${enunciado}\nRESPUESTA DE REFERENCIA: ${respuestaModelo}\nCONCEPTOS CLAVE: ${conceptos.join('; ')}\n` +
      `RESPUESTA DEL ESTUDIANTE:\n"""\n${respuestaAlumno.trim()}\n"""`
  }
}

class EstrategiaMemorizacion extends EstrategiaEquilibrada {
  readonly estilo: EstiloPedagogico = 'memorizacion'
  protected enfoque(): string {
    return 'Prioriza la retención literal: definiciones exactas, listas completas, cifras, fechas y términos técnicos tal como aparecen en la fuente.'
  }
  protected flashcards(): string {
    return 'Cada pregunta pide UN dato concreto (término, definición, cifra o elemento de una lista); la respuesta es exacta y muy corta, ' +
      'con las mismas palabras de la fuente.'
  }
  protected examen(): string {
    return 'Pregunta datos exactos; los distractores cambian un término, una cifra o un elemento de la lista.'
  }
  protected mapa(): string {
    return 'Usa los términos exactos de la fuente en ramas y subramas.'
  }
}

class EstrategiaCasos extends EstrategiaEquilibrada {
  readonly estilo: EstiloPedagogico = 'casos'
  protected enfoque(): string {
    return 'Enfócate en la aplicación: plantea situaciones realistas (un proyecto, una empresa, un paciente, un experimento, según el tema) ' +
      'donde el estudiante deba usar el concepto para decidir o explicar algo.'
  }
  protected flashcards(): string {
    return 'La pregunta describe un caso breve (1 o 2 oraciones) y pregunta qué concepto aplica o qué conviene hacer; ' +
      'la respuesta dice qué y por qué, en pocas palabras.'
  }
  protected examen(): string {
    return 'Cada enunciado es un mini caso práctico; la respuesta correcta es la decisión o explicación que respalda la fuente.'
  }
  protected mapa(): string {
    return 'En los detalles incluye ejemplos de aplicación.'
  }
}

class EstrategiaFeynman extends EstrategiaEquilibrada {
  readonly estilo: EstiloPedagogico = 'feynman'
  protected enfoque(): string {
    return 'Usa la técnica Feynman: el objetivo es que el estudiante pueda explicar cada idea con palabras simples, ' +
      'como a alguien que no conoce el tema, usando analogías cuando ayuden.'
  }
  protected flashcards(): string {
    return 'La pregunta pide explicar un concepto con palabras sencillas («Explica con tus palabras…», «¿Cómo le explicarías a alguien…?»); ' +
      'la respuesta es una explicación simple de 1 o 2 oraciones, sin tecnicismos innecesarios, con una analogía si ayuda.'
  }
  protected examen(): string {
    return 'Prefiere preguntas de comprensión («¿qué significa en la práctica…?», «¿cuál es la mejor explicación de…?»).'
  }
  protected mapa(): string {
    return 'Escribe los detalles en lenguaje sencillo, como explicándolo a un principiante.'
  }
}

const CLASES: Record<EstiloPedagogico, new (d: Dificultad, r: readonly TipoReactivo[]) => EstrategiaPrompt> = {
  equilibrado: EstrategiaEquilibrada,
  memorizacion: EstrategiaMemorizacion,
  casos: EstrategiaCasos,
  feynman: EstrategiaFeynman
}

/** Fábrica: devuelve la estrategia del preset (o la predeterminada si no hay preset). */
export function estrategiaDe(preset?: Partial<PresetEstudio> | null): EstrategiaPrompt {
  const p = normalizarPreset(preset)
  return new CLASES[p.estilo](p.dificultad, p.reactivos)
}
