/**
 * Asistente contextual del Kárdex: resumen de las fuentes, título sugerido y chat de preguntas.
 * Igual que el agente de estudio: intenta con OpenRouter (solo modelos gratis) y, si no hay clave
 * o falla, responde con el análisis local de fuentes.ts y explica el motivo.
 * Las respuestas se basan SOLO en las fuentes del cuaderno (documento + PDF de contexto).
 */
import type { MensajeChat, ReferenciaContexto, ResultadoAsistente, SolicitudAsistente } from '@shared/tipos'
import { normalizarTitulo } from '@shared/material'
import { configIA, type ConfigIA } from '../configuracion'
import { textoLocalContexto } from '../documentos'
import { ordenar } from './enrutador'
import { ErrorIA, completar } from './openrouter'
import { extraerObjetoJson } from './agente'
import { buscarRelevantes, fragmentar, responderLocal, resumirLocal, tituloLocal, type Fuente, type Fragmento } from './fuentes'

export const MOTOR_LOCAL = 'Análisis local'
const MAX_FRAGMENTOS_CHAT = 8
const MAX_HISTORIAL = 6
const NO_ENCONTRADO = 'No encuentro esa información en tus fuentes.'

const SISTEMA_JSON = 'Eres un tutor universitario que ayuda a estudiar en español. Te basas EXCLUSIVAMENTE en las fuentes ' +
  'que te da el usuario; no agregas datos externos ni inventas. Respondes SOLO con un objeto JSON válido, sin markdown ni bloques ```.'

const SISTEMA_CHAT = 'Eres el asistente de estudio de DocuMentor. Respondes en español, de forma clara y breve (máximo 180 palabras), ' +
  'usando SOLO la información de los FRAGMENTOS numerados y de los PDF adjuntos. Cita los fragmentos que uses con su número entre ' +
  `corchetes, por ejemplo [2]. Si la respuesta no está en las fuentes, responde exactamente: "${NO_ENCONTRADO}" y, si ayuda, ` +
  'sugiere qué tema sí cubren. No uses markdown (ni asteriscos ni encabezados); para listas usa líneas que empiecen con "• ".'

// ------------------------------------------------------------------ fuentes del cuaderno

interface FuentesCuaderno {
  legibles: Fuente[]
  /** PDF sin texto legible sin Internet: solo la IA en línea puede leerlos (plugin file-parser). */
  soloEnLinea: ReferenciaContexto[]
}

async function reunirFuentes(sol: SolicitudAsistente): Promise<FuentesCuaderno> {
  const legibles: Fuente[] = []
  const soloEnLinea: ReferenciaContexto[] = []
  if (sol.texto.trim()) legibles.push({ nombre: sol.nombreDocumento?.trim() || 'Documento', texto: sol.texto })
  for (const ref of sol.contextos) {
    const t = await textoLocalContexto(ref)
    if (t && t.trim().length > 40) legibles.push({ nombre: ref.nombre, texto: t })
    else soloEnLinea.push(ref)
  }
  return { legibles, soloEnLinea }
}

/** Reparte el límite de caracteres entre las fuentes para que ninguna se quede fuera. */
function bloqueFuentes(fuentes: Fuente[], maxCaracteres: number): string {
  const cuota = Math.max(1500, Math.floor(maxCaracteres / Math.max(1, fuentes.length)))
  return fuentes
    .map((f) => {
      const t = f.texto.trim()
      const recorte = t.length > cuota ? t.slice(0, cuota) + '\n[…texto recortado…]' : t
      return `### Fuente: ${f.nombre}\n"""\n${recorte}\n"""`
    })
    .join('\n\n')
}

// ------------------------------------------------------------------ OpenRouter

async function consultar<T>(cfg: ConfigIA, sistema: string, mensaje: string, pdfs: ReferenciaContexto[], senal: AbortSignal,
  convertir: (contenido: string) => T): Promise<{ valor: T; modelo: string }> {
  const errores: string[] = []
  for (const modelo of ordenar('flashcards', cfg.modelos, [])) {
    if (senal.aborted) throw new ErrorIA('Consulta cancelada.', false)
    try {
      let r
      try {
        r = await completar(cfg, modelo, sistema, mensaje, pdfs, senal)
      } catch (e) {
        if (!(e instanceof ErrorIA) || !e.message.includes('(429)')) throw e
        await new Promise((ok) => setTimeout(ok, 4000))
        r = await completar(cfg, modelo, sistema, mensaje, pdfs, senal)
      }
      return { valor: convertir(r.contenido), modelo: r.modelo }
    } catch (e) {
      if (e instanceof ErrorIA && !e.reintentable) throw e
      errores.push(`${modelo}: ${(e as Error).message}`)
    }
  }
  throw new ErrorIA(`Ningún modelo gratuito pudo responder:\n• ${errores.join('\n• ')}`, true)
}

const limpiarTexto = (t: string) => t.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*\*|__|^#+\s*/gm, '').trim()

function resumenEnLinea(cfg: ConfigIA, f: FuentesCuaderno, senal: AbortSignal) {
  const nombres = [...f.legibles.map((x) => `«${x.nombre}»`), ...f.soloEnLinea.map((x) => `«${x.nombre}» (PDF adjunto)`)].join(', ')
  const mensaje = `Resume las fuentes de estudio ${nombres}. "resumen" es un párrafo de 3 a 5 oraciones que explique de qué tratan ` +
    'y cómo se relacionan entre sí. "ideas" tiene de 3 a 6 ideas clave, cada una de una sola oración breve y fiel a la fuente.\n' +
    'Formato EXACTO:\n{"resumen":"...","ideas":["...","..."]}' + (f.legibles.length ? `\n\n${bloqueFuentes(f.legibles, cfg.maxCaracteres)}` : '')
  return consultar(cfg, SISTEMA_JSON, mensaje, f.soloEnLinea, senal, (c) => {
    const json = extraerObjetoJson(c)
    const texto = limpiarTexto(String(json.resumen ?? ''))
    if (texto.length < 20) throw new ErrorIA('respuesta sin resumen', true)
    const ideas = (Array.isArray(json.ideas) ? json.ideas : []).map((i) => limpiarTexto(String(i))).filter((i) => i.length > 3).slice(0, 6)
    return { texto, ideas }
  })
}

export function limpiarTituloSugerido(t: string): string {
  const limpio = limpiarTexto(t).split('\n')[0].replace(/^(t[íi]tulo\s*:\s*)/i, '').replace(/^["'«“]+|["'»”.]+$/g, '').trim()
  return normalizarTitulo(limpio.split(/\s+/).slice(0, 10).join(' '))
}

function tituloEnLinea(cfg: ConfigIA, f: FuentesCuaderno, senal: AbortSignal) {
  const mensaje = 'Propón un título para un cuaderno de estudio con estas fuentes. Máximo 8 palabras, en español, específico del ' +
    'tema (no genérico como "Apuntes" o "Resumen"), sin comillas ni punto final.\nFormato EXACTO:\n{"titulo":"..."}' +
    (f.legibles.length ? `\n\n${bloqueFuentes(f.legibles, Math.min(cfg.maxCaracteres, 6000))}` : '')
  return consultar(cfg, SISTEMA_JSON, mensaje, f.soloEnLinea, senal, (c) => {
    const t = limpiarTituloSugerido(String(extraerObjetoJson(c).titulo ?? ''))
    if (!t || t === 'Cuaderno sin título') throw new ErrorIA('respuesta sin título', true)
    return t
  })
}

/** Elige los fragmentos para la pregunta (y la anterior del usuario, para preguntas de seguimiento). */
export function fragmentosParaPregunta(fragmentos: Fragmento[], pregunta: string, historial: MensajeChat[]): Fragmento[] {
  const previa = [...historial].reverse().find((m) => m.rol === 'usuario')?.texto ?? ''
  let elegidos = buscarRelevantes(fragmentos, pregunta, MAX_FRAGMENTOS_CHAT) as Fragmento[]
  if (elegidos.length < 3 && previa) {
    for (const f of buscarRelevantes(fragmentos, `${previa} ${pregunta}`, MAX_FRAGMENTOS_CHAT)) {
      if (!elegidos.some((e) => e.fuente === f.fuente && e.orden === f.orden)) elegidos.push(f)
    }
  }
  if (!elegidos.length) elegidos = fragmentos.slice(0, 4)   // panorama general: el modelo dirá si no está
  return elegidos.slice(0, MAX_FRAGMENTOS_CHAT)
}

/** Quita las citas [n] del texto y devuelve las fuentes citadas. */
export function extraerCitas(respuesta: string, usados: Fragmento[]): { texto: string; fuentes: string[] } {
  const fuentes = new Set<string>()
  const texto = respuesta
    .replace(/\s*\[(\d+(?:\s*[,-]\s*\d+)*)\]/g, (_m, lista: string) => {
      for (const n of lista.split(/[,-]/).map((x) => Number(x.trim()))) {
        const f = usados[n - 1]
        if (f) fuentes.add(f.fuente)
      }
      return ''
    })
    .replace(/[ \t]+([.,;:])/g, '$1')
    .trim()
  return { texto, fuentes: texto.startsWith(NO_ENCONTRADO) ? [] : [...fuentes] }
}

function preguntaEnLinea(cfg: ConfigIA, f: FuentesCuaderno, pregunta: string, historial: MensajeChat[], senal: AbortSignal) {
  const usados = fragmentosParaPregunta(fragmentar(f.legibles), pregunta, historial)
  const contexto = usados.map((x, i) => `[${i + 1}] (${x.fuente}) ${x.texto}`).join('\n\n')
  const previos = historial.slice(-MAX_HISTORIAL)
    .map((m) => `${m.rol === 'usuario' ? 'Estudiante' : 'Asistente'}: ${m.texto.slice(0, 600)}`).join('\n')
  const mensaje = (contexto ? `FRAGMENTOS:\n${contexto}\n\n` : '') +
    (f.soloEnLinea.length ? `También tienes adjuntos estos PDF: ${f.soloEnLinea.map((p) => `«${p.nombre}»`).join(', ')}.\n\n` : '') +
    (previos ? `CONVERSACIÓN PREVIA:\n${previos}\n\n` : '') +
    `PREGUNTA DEL ESTUDIANTE: ${pregunta}`
  return consultar(cfg, SISTEMA_CHAT, mensaje, f.soloEnLinea, senal, (c) => {
    const t = limpiarTexto(c)
    if (!t) throw new ErrorIA('respuesta vacía', true)
    const r = extraerCitas(t, usados)
    // Si el modelo no citó, se muestran las fuentes de los fragmentos más relevantes
    if (!r.fuentes.length && !r.texto.startsWith(NO_ENCONTRADO)) r.fuentes = [...new Set(usados.slice(0, 2).map((u) => u.fuente))]
    if (!r.fuentes.length && f.soloEnLinea.length && !r.texto.startsWith(NO_ENCONTRADO)) r.fuentes = f.soloEnLinea.map((p) => p.nombre)
    return r
  })
}

// ------------------------------------------------------------------ local

function local(sol: SolicitudAsistente, f: FuentesCuaderno): { texto: string; ideas: string[]; fuentes: string[] } {
  if (!f.legibles.length) {
    throw new Error('Tus fuentes son PDF que solo puede leer la IA en línea. Configura tu API key de OpenRouter o agrega un documento de texto.')
  }
  const todas = f.legibles.map((x) => x.nombre)
  switch (sol.accion) {
    case 'resumen': {
      const r = resumirLocal(f.legibles)
      return { ...r, fuentes: todas }
    }
    case 'titulo':
      return { texto: tituloLocal(f.legibles), ideas: [], fuentes: todas }
    default: {
      const r = responderLocal(fragmentar(f.legibles), sol.pregunta ?? '', f.legibles)
      return { texto: r.texto, ideas: [], fuentes: r.fuentes }
    }
  }
}

// ------------------------------------------------------------------ API

const enCurso = new Map<string, AbortController>()

export function cancelar(idSolicitud: string): void {
  enCurso.get(idSolicitud)?.abort()
}

export async function ejecutar(sol: SolicitudAsistente): Promise<ResultadoAsistente> {
  const inicio = Date.now()
  const cfg = configIA()
  const control = new AbortController()
  enCurso.set(sol.idSolicitud, control)
  const fin = (r: { texto: string; ideas: string[]; fuentes: string[] }, motor: string, usoRespaldo: boolean, aviso: string | null): ResultadoAsistente =>
    ({ accion: sol.accion, ...r, motor, usoRespaldo, aviso, segundos: Math.round((Date.now() - inicio) / 100) / 10 })
  try {
    if (sol.accion === 'pregunta' && !sol.pregunta?.trim()) throw new Error('Escribe una pregunta.')
    const f = await reunirFuentes(sol)
    if (!f.legibles.length && !f.soloEnLinea.length) {
      throw new Error('Este cuaderno todavía no tiene fuentes. Abre o pega un documento, o agrega un PDF de contexto en Fuentes.')
    }
    const nombres = [...f.legibles.map((x) => x.nombre), ...f.soloEnLinea.map((x) => x.nombre)]
    if (cfg.apiKey) {
      try {
        switch (sol.accion) {
          case 'resumen': {
            const r = await resumenEnLinea(cfg, f, control.signal)
            return fin({ ...r.valor, fuentes: nombres }, r.modelo, false, null)
          }
          case 'titulo': {
            const r = await tituloEnLinea(cfg, f, control.signal)
            return fin({ texto: r.valor, ideas: [], fuentes: nombres }, r.modelo, false, null)
          }
          default: {
            const r = await preguntaEnLinea(cfg, f, sol.pregunta!.trim(), sol.historial ?? [], control.signal)
            return fin({ ...r.valor, ideas: [] }, r.modelo, false, null)
          }
        }
      } catch (e) {
        if (control.signal.aborted) throw new Error('Consulta cancelada.')
        const aviso = `No se pudo usar la IA en línea; se respondió con el análisis local de tus fuentes.\n\nMotivo: ${(e as Error).message}`
        return fin(local(sol, f), MOTOR_LOCAL, true, aviso)
      }
    }
    return fin(local(sol, f), MOTOR_LOCAL, false, null)
  } finally {
    enCurso.delete(sol.idSolicitud)
  }
}
