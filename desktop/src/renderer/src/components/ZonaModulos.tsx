/**
 * Distribución modular (v2.1): Kárdex, Fuentes, Estudio y Asistente se reordenan arrastrando el asa de su cabecera.
 * Mientras se arrastra, cada módulo muestra dos zonas de destino (antes / después). El orden se guarda en
 * las preferencias (y se sincroniza con la cuenta). También se puede mover con el teclado: asa + ← / →.
 */
import { useEffect, useState, type CSSProperties } from 'react'
import { GripVertical } from 'lucide-react'
import type { ModuloId } from '@shared/tipos'
import { moverModulo, NOMBRE_MODULO, normalizarLayout, ordenCss } from '@shared/layout'
import { useApp } from '../store'

const TIPO_ARRASTRE = 'application/x-documentor-modulo'

interface Arrastre { origen: ModuloId; destino: ModuloId | null; lado: 'antes' | 'despues' }

let arrastreActual: Arrastre | null = null
const oyentes = new Set<(a: Arrastre | null) => void>()
function emitir(a: Arrastre | null): void {
  arrastreActual = a
  oyentes.forEach((f) => f(a))
}

/** Estado del arrastre compartido entre los tres módulos (sin pasar por el store global). */
function useArrastre(): Arrastre | null {
  const [a, setA] = useState<Arrastre | null>(arrastreActual)
  useEffect(() => {
    oyentes.add(setA)
    return () => { oyentes.delete(setA) }
  }, [])
  return a
}

/** Estilo (order) y manejadores de destino para la raíz de un módulo. */
export function useModulo(id: ModuloId): {
  style: CSSProperties
  'data-modulo': ModuloId
  'data-destino'?: 'antes' | 'despues'
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
} {
  const orden = useApp((s) => s.preferencias?.layoutModulos)
  const arrastre = useArrastre()
  const css = ordenCss(orden)
  const esDestino = arrastre && arrastre.destino === id && arrastre.origen !== id
  return {
    style: { order: css[id] },
    'data-modulo': id,
    ...(esDestino ? { 'data-destino': arrastre!.lado } : {}),
    onDragOver: (e) => {
      if (!arrastreActual || !e.dataTransfer.types.includes(TIPO_ARRASTRE)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
      const lado = e.clientX < r.left + r.width / 2 ? 'antes' : 'despues'
      if (arrastreActual.destino !== id || arrastreActual.lado !== lado) emitir({ ...arrastreActual, destino: id, lado })
    },
    onDrop: (e) => {
      if (!arrastreActual || !e.dataTransfer.types.includes(TIPO_ARRASTRE)) return
      e.preventDefault()
      const { origen, lado } = arrastreActual
      emitir(null)
      if (origen === id) return
      const s = useApp.getState()
      const nuevo = moverModulo(normalizarLayout(s.preferencias?.layoutModulos), origen, id, lado)
      s.setLayout(nuevo)
    }
  }
}

/** Asa de arrastre para la cabecera de un módulo. */
export function AsaModulo({ id }: { id: ModuloId }) {
  const orden = useApp((s) => s.preferencias?.layoutModulos)
  const mover = (delta: -1 | 1) => {
    const actual = normalizarLayout(orden)
    const i = actual.indexOf(id)
    const j = i + delta
    if (j < 0 || j >= actual.length) return
    useApp.getState().setLayout(moverModulo(actual, id, actual[j], delta < 0 ? 'antes' : 'despues'))
  }
  return (
    <button className="asa-modulo" draggable data-tour="layout"
      aria-label={`Mover ${NOMBRE_MODULO[id]}: arrastra o usa las flechas izquierda y derecha`}
      title={`Arrastra para mover ${NOMBRE_MODULO[id]}`}
      onDragStart={(e) => {
        e.dataTransfer.setData(TIPO_ARRASTRE, id)
        e.dataTransfer.effectAllowed = 'move'
        const raiz = (e.currentTarget as HTMLElement).closest('[data-modulo]') as HTMLElement | null
        if (raiz) e.dataTransfer.setDragImage(raiz, 40, 24)
        emitir({ origen: id, destino: null, lado: 'antes' })
        document.documentElement.dataset.arrastrando = id
      }}
      onDragEnd={() => {
        emitir(null)
        delete document.documentElement.dataset.arrastrando
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') { e.preventDefault(); mover(-1) }
        if (e.key === 'ArrowRight') { e.preventDefault(); mover(1) }
      }}>
      <GripVertical size={15} />
    </button>
  )
}
