/**
 * v2.2 · Preset de estudio: estilo pedagógico, dificultad y tipos de reactivo.
 * Lo comparten la interfaz (selectores) y el proceso principal (estrategias de prompts y simulador).
 */
import type { Dificultad, EstiloPedagogico, PresetEstudio, TipoReactivo } from './tipos'

export const ESTILOS: readonly EstiloPedagogico[] = ['equilibrado', 'memorizacion', 'casos', 'feynman']
export const DIFICULTADES: readonly Dificultad[] = ['introductorio', 'intermedio', 'avanzado']
export const REACTIVOS: readonly TipoReactivo[] = ['opcion', 'vf', 'abierta']

export const NOMBRE_ESTILO: Record<EstiloPedagogico, string> = {
  equilibrado: 'Equilibrado',
  memorizacion: 'Memorización estricta',
  casos: 'Casos prácticos',
  feynman: 'Técnica Feynman'
}
export const DESCRIPCION_ESTILO: Record<EstiloPedagogico, string> = {
  equilibrado: 'Mezcla definiciones, relaciones y aplicación.',
  memorizacion: 'Datos exactos: definiciones, listas, cifras y términos.',
  casos: 'Situaciones reales donde hay que aplicar el concepto.',
  feynman: 'Explicar con palabras simples, como a alguien que no sabe del tema.'
}
export const NOMBRE_DIFICULTAD: Record<Dificultad, string> = {
  introductorio: 'Introductorio',
  intermedio: 'Intermedio',
  avanzado: 'Avanzado'
}
export const NOMBRE_REACTIVO: Record<TipoReactivo, string> = {
  opcion: 'Opción múltiple',
  vf: 'Verdadero / Falso',
  abierta: 'Respuesta abierta'
}

export const PRESET_PREDETERMINADO: PresetEstudio = { estilo: 'equilibrado', dificultad: 'intermedio', reactivos: ['opcion'] }

/** Acepta cualquier valor (JSON de un cuaderno, IPC) y devuelve un preset válido. */
export function normalizarPreset(v: unknown): PresetEstudio {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const estilo = ESTILOS.includes(o.estilo as EstiloPedagogico) ? (o.estilo as EstiloPedagogico) : PRESET_PREDETERMINADO.estilo
  const dificultad = DIFICULTADES.includes(o.dificultad as Dificultad) ? (o.dificultad as Dificultad) : PRESET_PREDETERMINADO.dificultad
  const lista = Array.isArray(o.reactivos) ? REACTIVOS.filter((r) => (o.reactivos as unknown[]).includes(r)) : []
  return { estilo, dificultad, reactivos: lista.length ? lista : [...PRESET_PREDETERMINADO.reactivos] }
}

/**
 * Reparte la cantidad pedida entre los tipos de reactivo elegidos, en el orden de REACTIVOS.
 * Ej.: 10 entre opción, V/F y abierta → 4, 3, 3.
 */
export function repartirReactivos(cantidad: number, tipos: readonly TipoReactivo[]): Record<TipoReactivo, number> {
  const elegidos = REACTIVOS.filter((t) => tipos.includes(t))
  const usar = elegidos.length ? elegidos : (['opcion'] as TipoReactivo[])
  const salida: Record<TipoReactivo, number> = { opcion: 0, vf: 0, abierta: 0 }
  const n = Math.max(0, Math.trunc(cantidad))
  usar.forEach((t, i) => { salida[t] = Math.floor(n / usar.length) + (i < n % usar.length ? 1 : 0) })
  return salida
}
