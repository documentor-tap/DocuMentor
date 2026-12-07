/**
 * Distribución modular de la ventana (v2.1): Kárdex, Fuentes, Estudio y Asistente se reordenan arrastrando su
 * cabecera. Funciones puras: las usan la interfaz, la configuración y las pruebas.
 */
import type { ModuloId } from './tipos'

export const MODULOS: readonly ModuloId[] = ['kardex', 'fuentes', 'estudio', 'asistente']
export const LAYOUT_ORIGINAL: readonly ModuloId[] = MODULOS

export const NOMBRE_MODULO: Record<ModuloId, string> = { kardex: 'Kárdex', fuentes: 'Fuentes', estudio: 'Estudio', asistente: 'Asistente' }

/**
 * Acepta cualquier valor guardado (config local o Supabase) y devuelve un orden válido y completo.
 * Un orden guardado antes de que existiera un módulo (p. ej. sin 'asistente') lo recibe al final.
 */
export function normalizarLayout(valor: unknown): ModuloId[] {
  const lista = Array.isArray(valor) ? valor : []
  const vistos: ModuloId[] = []
  for (const v of lista) {
    if (MODULOS.includes(v as ModuloId) && !vistos.includes(v as ModuloId)) vistos.push(v as ModuloId)
  }
  for (const m of MODULOS) if (!vistos.includes(m)) vistos.push(m)
  return vistos
}

export function esLayoutOriginal(orden: readonly ModuloId[] | null | undefined): boolean {
  const n = normalizarLayout(orden)
  return n.every((m, i) => m === LAYOUT_ORIGINAL[i])
}

/**
 * Mueve `origen` junto a `destino`: antes (lado 'antes') o después ('despues').
 * Si origen y destino son el mismo, devuelve el orden sin cambios.
 */
export function moverModulo(orden: readonly ModuloId[], origen: ModuloId, destino: ModuloId, lado: 'antes' | 'despues'): ModuloId[] {
  const base = normalizarLayout(orden)
  if (origen === destino) return base
  const sin = base.filter((m) => m !== origen)
  const i = sin.indexOf(destino)
  sin.splice(lado === 'antes' ? i : i + 1, 0, origen)
  return sin
}

/** Posición CSS (order) de cada módulo. */
export function ordenCss(orden: readonly ModuloId[] | null | undefined): Record<ModuloId, number> {
  const n = normalizarLayout(orden)
  return { kardex: n.indexOf('kardex'), fuentes: n.indexOf('fuentes'), estudio: n.indexOf('estudio'), asistente: n.indexOf('asistente') }
}
