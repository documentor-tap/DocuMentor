/**
 * Registro de eventos y estado del sistema para el modal «Estado del Sistema» (v2.1).
 * El registro vive en memoria (últimos 40 eventos): no guarda tokens, claves ni rutas privadas.
 */
import type { EventoSistema, NivelEvento } from '@shared/tipos'

const MAXIMO_EVENTOS = 40
const eventos: EventoSistema[] = []

export function registrarEvento(area: EventoSistema['area'], nivel: NivelEvento, mensaje: string): void {
  eventos.unshift({ fecha: Date.now(), area, nivel, mensaje: mensaje.slice(0, 400) })
  if (eventos.length > MAXIMO_EVENTOS) eventos.length = MAXIMO_EVENTOS
}

export function listarEventos(): EventoSistema[] {
  return eventos.map((e) => ({ ...e }))
}

/** Latencia de la última petición correcta a OpenRouter (la mide openrouter.ts). */
let latencia: { ms: number; fecha: number; modelo: string | null } | null = null

export function registrarLatenciaIA(ms: number, modelo: string | null): void {
  latencia = { ms: Math.max(0, Math.round(ms)), fecha: Date.now(), modelo }
}

export function ultimaLatenciaIA(): { ms: number; fecha: number; modelo: string | null } | null {
  return latencia ? { ...latencia } : null
}
