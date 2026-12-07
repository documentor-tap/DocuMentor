/**
 * v2.2 · Evaluación local de respuestas abiertas (sin IA): coincidencia de conceptos clave.
 * Se ignoran mayúsculas, acentos y la terminación de las palabras (p. ej. «requisito» ≈ «requisitos»),
 * así que el alumno no necesita escribir la frase exacta. La usa el simulador y también es el respaldo
 * cuando la IA en línea o Ollama no pueden calificar.
 */
import type { EvaluacionAbierta } from './tipos'

const VACIAS = new Set(['para', 'como', 'porque', 'entre', 'sobre', 'desde', 'hasta', 'cuando', 'donde', 'tiene', 'tienen',
  'puede', 'pueden', 'también', 'además', 'cada', 'todo', 'toda', 'todos', 'todas', 'este', 'esta', 'estos', 'estas', 'esto',
  'aquel', 'aquella', 'otro', 'otra', 'otros', 'otras', 'mismo', 'misma', 'según', 'mediante', 'durante', 'solo', 'sólo',
  'manera', 'forma', 'parte', 'hace', 'hacer', 'sido', 'será', 'están', 'están', 'fueron', 'había', 'muy', 'más', 'menos',
  'elemento', 'elementos', 'siguiente', 'siguientes', 'ejemplo', 'importante', 'general', 'permite', 'permiten', 'principal'])

/** Minúsculas, sin acentos ni signos. */
export function normalizarTexto(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ%\s]/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Raíz aproximada: los primeros 5 caracteres (o la palabra completa si es corta). */
const raiz = (p: string) => (p.length > 6 ? p.slice(0, Math.max(5, p.length - 3)) : p)

function palabrasSignificativas(t: string): string[] {
  return normalizarTexto(t).split(' ').filter((p) => (p.length >= 4 || /^\d/.test(p)) && !VACIAS.has(p))
}

/** Extrae hasta `max` conceptos clave de una respuesta de referencia (palabras largas, cifras y nombres propios). */
export function conceptosClaveDe(respuesta: string, max = 4): string[] {
  const vistos = new Set<string>()
  const salida: { p: string; peso: number; i: number }[] = []
  const originales = respuesta.replace(/[«»"“”()]/g, ' ').split(/\s+/)
  originales.forEach((o, i) => {
    const limpia = o.replace(/^[^\p{L}\d]+|[^\p{L}\d%]+$/gu, '')
    const n = normalizarTexto(limpia)
    if (!n || VACIAS.has(n) || (n.length < 5 && !/^\d/.test(n))) return
    const r = raiz(n)
    if (vistos.has(r)) return
    vistos.add(r)
    const peso = (/^\d/.test(n) ? 3 : 0) + (i > 0 && /^\p{Lu}/u.test(limpia) ? 2 : 0) + Math.min(n.length, 12) / 4
    salida.push({ p: limpia, peso, i })
  })
  return salida.sort((a, b) => b.peso - a.peso || a.i - b.i).slice(0, max).sort((a, b) => a.i - b.i).map((x) => x.p)
}

/** ¿El concepto (una o varias palabras) aparece en la respuesta? Basta con la mayoría de sus palabras. */
export function conceptoPresente(concepto: string, respuesta: string): boolean {
  const piezas = palabrasSignificativas(concepto)
  const resp = normalizarTexto(respuesta)
  if (!piezas.length) {
    const c = normalizarTexto(concepto)
    return !!c && resp.includes(c)
  }
  const raices = new Set(resp.split(' ').map(raiz))
  const tokens = resp.split(' ')
  const hay = (p: string) => raices.has(raiz(p)) || tokens.some((t) => t.length >= 4 && (t.startsWith(raiz(p)) || p.startsWith(raiz(t))))
  const encontradas = piezas.filter(hay).length
  return encontradas >= Math.ceil(piezas.length / 2)
}

/** Califica de 0 a 100 según los conceptos clave presentes, con retroalimentación en español. */
export function evaluarLocal(conceptos: string[], respuestaAlumno: string, motor = 'Evaluación local'): EvaluacionAbierta {
  const lista = conceptos.map((c) => c.trim()).filter(Boolean)
  const r = respuestaAlumno.trim()
  if (!r) return { puntaje: 0, retroalimentacion: 'No escribiste una respuesta.', motor, encontrados: [] }
  if (!lista.length) return { puntaje: 100, retroalimentacion: 'Respuesta registrada.', motor, encontrados: [] }
  const encontrados = lista.filter((c) => conceptoPresente(c, r))
  const faltan = lista.filter((c) => !encontrados.includes(c))
  let puntaje = Math.round((encontrados.length / lista.length) * 100)
  // Una respuesta de una o dos palabras no explica nada aunque acierte un término.
  if (palabrasSignificativas(r).length < 3 && lista.length > 1) puntaje = Math.min(puntaje, 50)
  const partes: string[] = []
  if (puntaje >= 85) partes.push('¡Muy bien! Tu respuesta cubre las ideas clave.')
  else if (puntaje >= 60) partes.push('Vas bien: tu respuesta tiene lo esencial.')
  else if (encontrados.length) partes.push('Tu respuesta va en la dirección correcta, pero le faltan ideas importantes.')
  else partes.push('Tu respuesta no menciona las ideas clave de la fuente.')
  if (encontrados.length) partes.push(`Mencionaste: ${encontrados.join(', ')}.`)
  if (faltan.length) partes.push(`Te faltó: ${faltan.join(', ')}.`)
  return { puntaje, retroalimentacion: partes.join(' '), motor, encontrados }
}
