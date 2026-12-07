/**
 * v2.2 · Calificación de respuestas abiertas (0–100 % con retroalimentación).
 * Orden: OpenRouter (si hay API key) → Ollama (si está activo) → evaluación local por conceptos clave.
 * La estrategia del preset ajusta qué tan exigente es la IA según la dificultad.
 */
import type { EvaluacionAbierta, PresetEstudio, SolicitudEvaluacion } from '@shared/tipos'
import { evaluarLocal } from '@shared/evaluacion'
import { configIA, configOllama } from '../configuracion'
import { estrategiaDe } from './estrategias'
import { completar, ErrorIA } from './openrouter'
import { completarOllama } from './ollama'
import { extraerObjetoJson } from './agente'

const MODELOS_A_PROBAR = 3

/** Lee {"puntaje", "retroalimentacion"} de la respuesta de un modelo. */
export function evaluacionDesdeRespuesta(contenido: string, motor: string): EvaluacionAbierta {
  const json = extraerObjetoJson(contenido)
  const bruto = typeof json.puntaje === 'number' ? json.puntaje : Number(String(json.puntaje ?? '').replace(/[^\d.]/g, ''))
  if (json.puntaje === undefined || json.puntaje === null || json.puntaje === '' || !Number.isFinite(bruto)) throw new ErrorIA('la calificación no trae un puntaje', true)
  // Algunos modelos califican de 0 a 1 (p. ej. 0.75)
  const puntaje = bruto > 0 && bruto < 1 ? bruto * 100 : bruto
  const retro = String(json.retroalimentacion ?? json.feedback ?? '').trim()
  if (!retro) throw new ErrorIA('la calificación no trae retroalimentación', true)
  return { puntaje: Math.max(0, Math.min(100, Math.round(puntaje))), retroalimentacion: retro.slice(0, 1200), motor }
}

export async function evaluar(sol: SolicitudEvaluacion, preset?: PresetEstudio | null): Promise<EvaluacionAbierta> {
  const local = evaluarLocal(sol.conceptosClave, sol.respuestaAlumno)
  if (!sol.respuestaAlumno.trim()) return local
  const estrategia = estrategiaDe(preset)
  const sistema = estrategia.sistema()
  const mensaje = estrategia.promptEvaluacion(sol.enunciado, sol.respuestaModelo, sol.conceptosClave, sol.respuestaAlumno)
  const motivos: string[] = []
  const cfg = configIA()
  if (cfg.apiKey) {
    for (const modelo of cfg.modelos.slice(0, MODELOS_A_PROBAR)) {
      try {
        const r = await completar(cfg, modelo, sistema, mensaje, [])
        return { ...evaluacionDesdeRespuesta(r.contenido, r.modelo), encontrados: local.encontrados }
      } catch (e) {
        motivos.push(`${modelo}: ${(e as Error).message}`)
        if (e instanceof ErrorIA && !e.reintentable) break
      }
    }
  }
  const ollama = configOllama()
  if (ollama.activo && ollama.modelo) {
    try {
      const r = await completarOllama(ollama.modelo, sistema, mensaje)
      return { ...evaluacionDesdeRespuesta(r, `Ollama · ${ollama.modelo}`), encontrados: local.encontrados }
    } catch (e) {
      motivos.push(`Ollama: ${(e as Error).message}`)
    }
  }
  return motivos.length ? { ...local, motor: 'Evaluación local (la IA no respondió)' } : local
}
