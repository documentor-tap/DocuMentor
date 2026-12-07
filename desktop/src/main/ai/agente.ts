/**
 * Agente de estudio (porta AgenteEstudio + GeneradorOpenRouter de la v1.2).
 * Orden de motores (v2.2): OpenRouter (solo modelos gratis, en el orden del enrutador) →
 * Ollama local (si el usuario lo activó) → simulador local. Si un motor falla se explica el motivo.
 * Los prompts los arma la estrategia pedagógica del preset (estrategias.ts).
 */
import type {
  Flashcard, PreguntaExamen, ReferenciaContexto, ResultadoGeneracion, SolicitudGeneracion
} from '@shared/tipos'
import { contarPalabras, infografiaDesdeJson, mapaDesdeJson, maximoPorPalabras, NUMERO_OPCIONES, OPCIONES_VF } from '@shared/material'
import { conceptosClaveDe } from '@shared/evaluacion'
import { configIA, configOllama, type ConfigIA } from '../configuracion'
import { describirContexto, textoLocalContexto } from '../documentos'
import { ordenar, necesitaCatalogo } from './enrutador'
import { ErrorIA, completar, listarModelosGratis } from './openrouter'
import { Simulador } from './simulador'
import { justificacionDesdeTexto } from './fuentes'
import { estrategiaDe, type EstrategiaPrompt } from './estrategias'
import { completarOllama } from './ollama'

const MAX_MODELOS_DESCUBIERTOS = 3

let catalogo: string[] | null = null
const simulador = new Simulador()

// ------------------------------------------------------------------ interpretación de respuestas

export function extraerObjetoJson(contenido: string): Record<string, unknown> {
  const t = contenido.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
  const inicio = t.indexOf('{')
  const fin = t.lastIndexOf('}')
  if (inicio < 0 || fin <= inicio) throw new ErrorIA('la respuesta no contiene JSON', true)
  const json = JSON.parse(t.slice(inicio, fin + 1))
  if (!json || typeof json !== 'object' || Array.isArray(json)) throw new ErrorIA('la respuesta no es un objeto JSON', true)
  return json
}

function arreglo(json: Record<string, unknown>, clave: string): unknown[] {
  if (Array.isArray(json[clave])) return json[clave] as unknown[]
  return (Object.values(json).find(Array.isArray) as unknown[]) ?? []
}

const txt = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim())
const quitarLetra = (o: string) => o.replace(/^[A-Da-d][).:-]\s+/, '').trim()

function indiceCorrecto(valor: unknown, opciones: string[]): number {
  if (typeof valor === 'number') {
    const i = Math.trunc(valor)
    if (i >= 0 && i < opciones.length) return i
    return i === opciones.length ? i - 1 : -1
  }
  const t = txt(valor)
  if (/^[A-D]\)?\.?$/i.test(t)) return t.toUpperCase().charCodeAt(0) - 65
  if (/^\d$/.test(t)) return indiceCorrecto(Number(t), opciones)
  const buscado = quitarLetra(t).toLowerCase()
  return opciones.findIndex((o) => o.toLowerCase() === buscado)
}

export function convertirFlashcards(json: Record<string, unknown>, cantidad: number): Flashcard[] {
  const lista: Flashcard[] = []
  for (const e of arreglo(json, 'flashcards')) {
    if (lista.length >= cantidad || !e || typeof e !== 'object') continue
    const pregunta = txt((e as any).pregunta)
    const respuesta = txt((e as any).respuesta)
    if (pregunta && respuesta) lista.push({ pregunta, respuesta })
  }
  return lista
}

/** Si el modelo no justificó una pregunta, se usa la oración de la fuente que contiene la respuesta. */
export function conJustificacion(preguntas: PreguntaExamen[], fuente: string): PreguntaExamen[] {
  return preguntas.map((p) => {
    if (p.justificacion || p.tipo) return p
    const j = justificacionDesdeTexto(fuente, p)
    return j ? { ...p, justificacion: j } : p
  })
}

/** «true», «verdadero», «V», 0 → true; «false», «falso», «F», 1 → false; otro valor → null. */
function valorVerdad(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v
  if (typeof v === 'number') return v === 0 ? true : v === 1 ? false : null
  const t = txt(v).toLowerCase()
  if (['true', 'verdadero', 'verdadera', 'v', 'cierto', 'a'].includes(t)) return true
  if (['false', 'falso', 'falsa', 'f', 'b'].includes(t)) return false
  return null
}

function tipoDeElemento(p: Record<string, unknown>): 'opcion' | 'vf' | 'abierta' {
  const t = txt(p.tipo).toLowerCase()
  if (t === 'vf' || t.startsWith('verdadero')) return 'vf'
  if (t === 'abierta' || t.startsWith('respuesta')) return 'abierta'
  if (t) return 'opcion'
  if (typeof p.correcta === 'boolean') return 'vf'
  if (p.respuestaModelo !== undefined && !Array.isArray(p.opciones)) return 'abierta'
  return 'opcion'
}

export function convertirPreguntas(json: Record<string, unknown>, cantidad: number, azar = Math.random): PreguntaExamen[] {
  const lista: PreguntaExamen[] = []
  for (const e of arreglo(json, 'preguntas')) {
    if (lista.length >= cantidad || !e || typeof e !== 'object') continue
    const p = e as Record<string, unknown>
    const enunciado = txt(p.enunciado)
    if (!enunciado) continue
    const justificacion = txt(p.justificacion).slice(0, 600)
    const tipo = tipoDeElemento(p)
    if (tipo === 'vf') {
      const verdad = valorVerdad(p.correcta)
      if (verdad === null) continue
      const pregunta: PreguntaExamen = { tipo: 'vf', enunciado, opciones: [...OPCIONES_VF], correcta: verdad ? 0 : 1, seleccionada: -1 }
      if (justificacion) pregunta.justificacion = justificacion
      lista.push(pregunta)
      continue
    }
    if (tipo === 'abierta') {
      const modelo = txt(p.respuestaModelo).slice(0, 1500)
      if (!modelo) continue
      const dados = Array.isArray(p.conceptosClave) ? p.conceptosClave.map(txt).filter(Boolean).slice(0, 6) : []
      const conceptos = dados.length ? dados : conceptosClaveDe(modelo, 4)
      if (!conceptos.length) continue
      lista.push({ tipo: 'abierta', enunciado, opciones: [], correcta: -1, seleccionada: -1, respuestaModelo: modelo, conceptosClave: conceptos })
      continue
    }
    const opciones = Array.isArray(p.opciones) ? p.opciones.map((o) => quitarLetra(txt(o))) : []
    const distintas = new Set(opciones.map((o) => o.toLowerCase()))
    const correcta = indiceCorrecto(p.correcta, opciones)
    if (opciones.length !== NUMERO_OPCIONES || distintas.size !== opciones.length || distintas.has('') || correcta < 0) continue
    // Se barajan las opciones: los modelos tienden a poner la correcta siempre en A
    const textoCorrecto = opciones[correcta]
    for (let i = opciones.length - 1; i > 0; i--) {
      const j = Math.floor(azar() * (i + 1))
      ;[opciones[i], opciones[j]] = [opciones[j], opciones[i]]
    }
    const pregunta: PreguntaExamen = { enunciado, opciones, correcta: opciones.indexOf(textoCorrecto), seleccionada: -1 }
    if (justificacion) pregunta.justificacion = justificacion
    lista.push(pregunta)
  }
  return lista
}

// ------------------------------------------------------------------ OpenRouter

type Contenido = Omit<ResultadoGeneracion, 'motor' | 'usoRespaldo' | 'aviso' | 'segundos' | 'tipo'>

/** Convierte el JSON del modelo en material del tipo pedido. */
function convertirContenido(sol: SolicitudGeneracion, json: Record<string, unknown>, texto: string): Contenido {
  switch (sol.tipo) {
    case 'flashcards': return { flashcards: convertirFlashcards(json, sol.cantidad) }
    case 'examen': return { preguntas: conJustificacion(convertirPreguntas(json, sol.cantidad), texto) }
    case 'mapa_mental': return { mapaMental: mapaDesdeJson(json) }
    default: return { infografia: infografiaDesdeJson(json) }
  }
}
const vacio = (c: Contenido) => (c.flashcards && !c.flashcards.length) || (c.preguntas && !c.preguntas.length)

/** Fuentes ya preparadas para un motor: texto (con los rangos de PDF ya extraídos) y PDF que van completos. */
interface Fuentes { texto: string; pdfs: ReferenciaContexto[] }

async function generarEnLinea(cfg: ConfigIA, sol: SolicitudGeneracion, fuentes: Fuentes, estrategia: EstrategiaPrompt,
  avisos: string[], senal: AbortSignal): Promise<{ contenido: Contenido; modelo: string }> {
  const errores: string[] = []
  const probados = new Set<string>()
  const limiteTiempo = Date.now() + cfg.timeoutSegundos * 2000
  const obtenerCatalogo = async (): Promise<string[]> => {
    if (catalogo) return catalogo
    try {
      catalogo = await listarModelosGratis(cfg)
    } catch (e) {
      errores.push(`catálogo de modelos: ${(e as Error).message}`)
      return []
    }
    return catalogo
  }
  const sistema = estrategia.sistema()
  const mensaje = estrategia.prompt(sol.tipo, fuentes.texto, sol.cantidad, fuentes.pdfs)

  const intentar = async (modelos: string[]) => {
    for (const modelo of modelos) {
      if (senal.aborted) throw new ErrorIA('Generación cancelada.', false)
      if (Date.now() > limiteTiempo) {
        errores.push('se agotó el tiempo total de espera; no se probaron más modelos')
        return null
      }
      probados.add(modelo)
      try {
        let r
        try {
          r = await completar(cfg, modelo, sistema, mensaje, fuentes.pdfs, senal)
        } catch (e) {
          if (!(e instanceof ErrorIA) || !e.message.includes('(429)')) throw e
          await new Promise((ok) => setTimeout(ok, 4000))
          r = await completar(cfg, modelo, sistema, mensaje, fuentes.pdfs, senal)
        }
        const contenido = convertirContenido(sol, extraerObjetoJson(r.contenido), fuentes.texto)
        if (vacio(contenido)) throw new ErrorIA('respuesta sin elementos válidos', true)
        return { contenido, modelo: r.modelo }
      } catch (e) {
        if (e instanceof ErrorIA && !e.reintentable) throw e
        errores.push(`${modelo}: ${e instanceof ErrorIA ? e.message : `respuesta con formato inválido (${(e as Error).message})`}`)
      }
    }
    return null
  }

  const cat = necesitaCatalogo(sol.tipo) && cfg.descubrirModelos ? await obtenerCatalogo() : []
  let resultado = await intentar(ordenar(sol.tipo, cfg.modelos, cat))
  if (!resultado && cfg.descubrirModelos) {
    const extra = (await obtenerCatalogo()).filter((m) => !probados.has(m)).slice(0, MAX_MODELOS_DESCUBIERTOS)
    resultado = await intentar(extra)
  }
  if (!resultado) throw new ErrorIA(`Ningún modelo gratuito pudo generar el material:\n• ${errores.join('\n• ')}`, true)
  avisarIncompletos(sol, resultado.contenido, avisos)
  return resultado
}

function avisarIncompletos(sol: SolicitudGeneracion, c: Contenido, avisos: string[]): void {
  const generados = c.flashcards?.length ?? c.preguntas?.length
  if (generados !== undefined && generados < sol.cantidad) {
    avisos.push(`Pediste ${sol.cantidad} y la IA generó ${generados} válidos (se descartan los incompletos o mal formados).`)
  }
}

// ------------------------------------------------------------------ Ollama (v2.2)

/** Ollama no lee PDF: recibe el texto del documento y el texto legible de los PDF de contexto. */
async function generarConOllama(modelo: string, sol: SolicitudGeneracion, estrategia: EstrategiaPrompt, maxCaracteres: number,
  avisos: string[], senal: AbortSignal): Promise<Contenido> {
  const texto = (await textoCombinado(sol.texto, sol.contextos)).slice(0, maxCaracteres)
  if (!texto.trim()) throw new Error('Ollama solo puede leer texto, y las fuentes no tienen texto legible.')
  const contenido = convertirContenido(sol, extraerObjetoJson(await completarOllama(modelo, estrategia.sistema(),
    estrategia.prompt(sol.tipo, texto, sol.cantidad, []), senal)), texto)
  if (vacio(contenido)) throw new Error('el modelo local no devolvió elementos válidos')
  avisarIncompletos(sol, contenido, avisos)
  return contenido
}

// ------------------------------------------------------------------ simulador y agente

/** Texto del documento más el texto legible de cada PDF de contexto (solo su rango de páginas, si tiene). */
async function textoCombinado(texto: string, pdfs: ReferenciaContexto[]): Promise<string> {
  const partes = [texto.trim()]
  for (const p of pdfs) {
    const t = await textoLocalContexto(p)
    if (t) partes.push(t.trim())
  }
  return partes.filter(Boolean).join('\n\n')
}

/**
 * v2.2: los PDF de contexto con rango de páginas no se mandan completos: se extrae el texto de
 * esas páginas en el equipo y se agrega al texto. Si el PDF no tiene texto legible (escaneado),
 * se manda completo y se avisa.
 */
export async function prepararFuentes(texto: string, pdfs: ReferenciaContexto[], avisos: string[]): Promise<Fuentes> {
  const partes: string[] = []
  const completos: ReferenciaContexto[] = []
  for (const p of pdfs) {
    if (!p.paginas) { completos.push(p); continue }
    const t = await textoLocalContexto(p)
    if (t?.trim()) partes.push(`[«${p.nombre}», páginas ${p.paginas.desde} a ${p.paginas.hasta}]\n${t.trim()}`)
    else {
      const { paginas: _p, ...todo } = p
      completos.push(todo)
      avisos.push(`«${p.nombre}» no tiene texto legible (¿escaneado?), así que se envió completo y no solo las páginas ${p.paginas.desde}–${p.paginas.hasta}.`)
    }
  }
  return { texto: [texto, ...partes].filter((x) => x.trim()).join('\n\n'), pdfs: completos }
}

async function generarLocal(sol: SolicitudGeneracion): Promise<Contenido> {
  const fuente = await textoCombinado(sol.texto, sol.contextos)
  switch (sol.tipo) {
    case 'flashcards': return { flashcards: simulador.generarFlashcards(fuente, sol.cantidad, sol.preset) }
    case 'examen': return { preguntas: simulador.generarExamen(fuente, sol.cantidad, sol.preset) }
    case 'mapa_mental': return { mapaMental: simulador.generarMapaMental(fuente) }
    default: return { infografia: simulador.generarInfografia(fuente) }
  }
}

const enCurso = new Map<string, AbortController>()

export function cancelar(idSolicitud: string): void {
  enCurso.get(idSolicitud)?.abort()
}

export async function generar(sol: SolicitudGeneracion): Promise<ResultadoGeneracion> {
  const inicio = Date.now()
  const cfg = configIA()
  const ollama = configOllama()
  const estrategia = estrategiaDe(sol.preset)
  const control = new AbortController()
  enCurso.set(sol.idSolicitud, control)
  const avisos: string[] = []
  const motivos: string[] = []
  const terminar = (c: Contenido, motor: string, usoRespaldo: boolean): ResultadoGeneracion => {
    const a = [...avisos]
    if (usoRespaldo && motivos.length) a.push(`${motor === simulador.nombre ? 'El material se generó con el simulador local' : `El material se generó con ${motor}`} porque:\n• ${motivos.join('\n• ')}`)
    return { tipo: sol.tipo, ...c, motor, usoRespaldo, aviso: a.length ? a.join('\n\n') : null, segundos: Math.round((Date.now() - inicio) / 100) / 10 }
  }
  const cancelado = () => { if (control.signal.aborted) throw new Error('Generación cancelada.') }
  try {
    if (cfg.apiKey) {
      try {
        const fuentes = await prepararFuentes(sol.texto.trim(), sol.contextos, avisos)
        if (fuentes.texto.length > cfg.maxCaracteres) {
          avisos.push(`El texto tiene ${fuentes.texto.length} caracteres; se enviaron solo los primeros ${cfg.maxCaracteres} a la IA. ` +
            'Para cubrir el resto, selecciona otro fragmento y usa «Generar desde selección», o elige un rango de páginas más corto.')
          fuentes.texto = fuentes.texto.slice(0, cfg.maxCaracteres)
        }
        const r = await generarEnLinea(cfg, sol, fuentes, estrategia, avisos, control.signal)
        return terminar(r.contenido, r.modelo, false)
      } catch (e) {
        cancelado()
        motivos.push(`OpenRouter: ${(e as Error).message}`)
      }
    }
    if (ollama.activo && ollama.modelo) {
      try {
        const c = await generarConOllama(ollama.modelo, sol, estrategia, cfg.maxCaracteres, avisos, control.signal)
        return terminar(c, `Ollama · ${ollama.modelo}`, motivos.length > 0)
      } catch (e) {
        cancelado()
        motivos.push(`Ollama: ${(e as Error).message}`)
      }
    }
    return terminar(await generarLocal(sol), simulador.nombre, motivos.length > 0)
  } finally {
    enCurso.delete(sol.idSolicitud)
  }
}

/** Máximo de elementos (1 por cada 20 palabras del texto y de los PDF, hasta 25). */
export async function calcularCapacidad(texto: string, contextos: ReferenciaContexto[]): Promise<number> {
  const cfg = configIA()
  if (cfg.apiKey) {
    const t = texto.trim().slice(0, cfg.maxCaracteres)
    let palabras = contarPalabras(t)
    for (const c of contextos) palabras += (await describirContexto(c)).palabrasEstimadas
    return maximoPorPalabras(palabras)
  }
  const fuente = await textoCombinado(texto, contextos)
  if (configOllama().activo) return maximoPorPalabras(contarPalabras(fuente))
  return simulador.calcularMaximo(fuente)   // el simulador solo puede generar tantos como conceptos encuentre
}
