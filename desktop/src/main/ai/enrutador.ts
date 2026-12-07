/**
 * Ordena los modelos gratuitos según la herramienta (porta EnrutadorModelos de la v1.2):
 * las herramientas visuales prueban primero modelos grandes del catálogo, buenos para JSON estructurado.
 */
import type { TipoMaterial } from '@shared/tipos'
import { ROUTER_GRATIS, esModeloGratis } from '../configuracion'

export const MAXIMO_MODELOS = 5
const MAXIMO_PREFERIDOS_CATALOGO = 2
const FAMILIAS_ESTRUCTURADAS = [
  'qwen3', 'qwen-2.5-72b', 'qwen', 'llama-3.3-70b', 'llama-3.1-70b', 'gemma-3-27b', 'mistral-small',
  'deepseek', 'gpt-oss', 'glm', 'llama', 'gemma', 'mistral'
]

export const esVisual = (t: TipoMaterial): boolean => t === 'mapa_mental' || t === 'infografia'
export const necesitaCatalogo = esVisual

export function esPequeno(modelo: string): boolean {
  return /[^0-9.](0\.\d|[1-9])(\.\d)?b(\b|[-:])/.test(modelo.toLowerCase())
}

export function puntuarEstructurado(modelo: string): number {
  const id = modelo.toLowerCase()
  let base = FAMILIAS_ESTRUCTURADAS.findIndex((f) => id.includes(f))
  if (base < 0) base = FAMILIAS_ESTRUCTURADAS.length + 1
  if (/(code|coder|vision|-vl|omni|audio|guard|safety)/.test(id)) base += 20
  return base + (esPequeno(id) ? 10 : 0)
}

export function ordenar(tipo: TipoMaterial, configurados: string[], catalogo: string[]): string[] {
  const gratis = (l: string[]) => l.map((m) => m.trim()).filter(esModeloGratis)
  const orden = new Set<string>()
  if (esVisual(tipo)) {
    const candidatos = [...gratis(catalogo)].sort((a, b) => puntuarEstructurado(a) - puntuarEstructurado(b))
    for (const m of candidatos) {
      if (orden.size >= MAXIMO_PREFERIDOS_CATALOGO || esPequeno(m)) break
      orden.add(m)
    }
  }
  gratis(configurados).forEach((m) => orden.add(m))
  if (!orden.size) orden.add(ROUTER_GRATIS)
  return [...orden].slice(0, MAXIMO_MODELOS)
}
