/**
 * Distribución modular. Kárdex, Fuentes, Estudio y Asistente se acomodan arrastrando el asa de su cabecera.
 * - v2.1: a un lado o al otro de otro panel.
 * - v2.3: también arriba o abajo (paneles apilados en la misma columna). Mientras se arrastra, el panel de destino
 *   marca la mitad donde caerá («Fuentes irá arriba») y una vista previa en miniatura muestra cómo quedará la
 *   ventana al soltar. Con el teclado: asa + flechas (← → cambian de columna, ↑ ↓ apilan).
 * La ventana es una cuadrícula CSS: cada panel recibe su columna y sus filas; no se vuelve a montar al moverlo.
 */
import { useEffect, useState, type CSSProperties } from 'react'
import { GripVertical } from 'lucide-react'
import type { ModuloId } from '@shared/tipos'
import { colocarModulo, cuadricula, moverConTeclado, NOMBRE_MODULO, normalizarDistribucion, ordenCss, type Distribucion, type Lado } from '@shared/layout'
import { useApp } from '../store'

const TIPO_ARRASTRE = 'application/x-documentor-modulo'

interface Arrastre { origen: ModuloId; destino: ModuloId | null; lado: Lado }

let arrastreActual: Arrastre | null = null
const oyentes = new Set<(a: Arrastre | null) => void>()
function emitir(a: Arrastre | null): void {
  arrastreActual = a
  oyentes.forEach((f) => f(a))
}

/** Estado del arrastre compartido entre los paneles (sin pasar por el store global). */
function useArrastre(): Arrastre | null {
  const [a, setA] = useState<Arrastre | null>(arrastreActual)
  useEffect(() => {
    oyentes.add(setA)
    return () => { oyentes.delete(setA) }
  }, [])
  return a
}

const TEXTO_LADO: Record<Lado, string> = { izquierda: 'a la izquierda', derecha: 'a la derecha', arriba: 'arriba', abajo: 'abajo' }

/** Lo que decide la cuadrícula. Se lee con selectores sueltos: la ventana no se recalcula con cada cambio del store. */
interface Ventana {
  d: unknown
  conCuaderno: boolean
  ampliado: boolean
  fuentesAbiertas: boolean
  kardexAbierto: boolean
  asistenteAbierto: boolean
}
function useVentana(): Ventana {
  return {
    d: useApp((s) => s.preferencias?.layoutModulos),
    conCuaderno: useApp((s) => !!s.cuaderno),
    ampliado: useApp((s) => s.ampliado),
    fuentesAbiertas: useApp((s) => s.fuentesAbiertas),
    kardexAbierto: useApp((s) => s.kardexAbierto),
    asistenteAbierto: useApp((s) => s.asistenteAbierto)
  }
}

/** Paneles visibles cuando la ventana usa la cuadrícula (con un cuaderno abierto y sin modo ampliado). */
function visibles(s: Ventana): ModuloId[] | null {
  if (!s.conCuaderno || s.ampliado) return null
  return ['kardex', ...(s.fuentesAbiertas ? ['fuentes' as const] : []), 'estudio', 'asistente']
}

/** Ancho de una columna según sus paneles: Estudio se estira; los demás usan su ancho (o 60 px si están plegados). */
function anchoColumna(col: ModuloId[], s: Ventana): string {
  if (col.includes('estudio')) return 'minmax(var(--min-estudio, 400px), 1fr)'
  const anchos = col.map((m) =>
    m === 'kardex' ? (s.kardexAbierto ? 'var(--ancho-kardex)' : '60px')
      : m === 'asistente' ? (s.asistenteAbierto ? 'var(--ancho-asistente)' : '60px')
        : 'var(--ancho-fuentes)')
  const unicos = [...new Set(anchos)]
  return unicos.length === 1 ? unicos[0]! : `max(${unicos.join(', ')})`
}

function plantilla(d: Distribucion, vis: ModuloId[], s: Ventana) {
  const c = cuadricula(d, vis)
  return {
    ...c,
    estilo: {
      display: 'grid',
      gridTemplateColumns: c.columnas.map((col) => anchoColumna(col, s)).join(' '),
      gridTemplateRows: `repeat(${c.filas}, minmax(0, 1fr))`
    } as CSSProperties
  }
}

/** Estilo de la cuadrícula para el contenedor .main (undefined = fila simple de siempre). */
export function useCuadriculaPrincipal(): CSSProperties | undefined {
  const s = useVentana()
  const vis = visibles(s)
  return vis ? plantilla(normalizarDistribucion(s.d), vis, s).estilo : undefined
}

/** Lado más cercano al cursor dentro del panel. */
function ladoCercano(e: React.DragEvent): Lado {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height
  const distancias: [Lado, number][] = [['izquierda', x], ['derecha', 1 - x], ['arriba', y], ['abajo', 1 - y]]
  return distancias.reduce((a, b) => (b[1] < a[1] ? b : a))[0]
}

/** Estilo (cuadrícula u orden) y manejadores de destino para la raíz de un panel. */
export function useModulo(id: ModuloId): {
  style: CSSProperties
  'data-modulo': ModuloId
  'data-destino'?: Lado
  'data-etiqueta'?: string
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
} {
  const s = useVentana()
  const arrastre = useArrastre()
  const d = s.d
  const vis = visibles(s)
  const celda = vis ? cuadricula(d, vis).celdas[id] : undefined
  const style: CSSProperties = celda ? { gridColumn: celda.columna, gridRow: `${celda.fila} / span ${celda.filas}` } : { order: ordenCss(d)[id] }
  const esDestino = arrastre && arrastre.destino === id && arrastre.origen !== id
  return {
    style,
    'data-modulo': id,
    ...(esDestino ? { 'data-destino': arrastre!.lado, 'data-etiqueta': `${NOMBRE_MODULO[arrastre!.origen]} irá ${TEXTO_LADO[arrastre!.lado]}` } : {}),
    onDragOver: (e) => {
      if (!arrastreActual || !e.dataTransfer.types.includes(TIPO_ARRASTRE)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      const lado = ladoCercano(e)
      if (arrastreActual.destino !== id || arrastreActual.lado !== lado) emitir({ ...arrastreActual, destino: id, lado })
    },
    onDrop: (e) => {
      if (!arrastreActual || !e.dataTransfer.types.includes(TIPO_ARRASTRE)) return
      e.preventDefault()
      const { origen } = arrastreActual
      const lado = ladoCercano(e)
      emitir(null)
      if (origen === id) return
      const st = useApp.getState()
      st.setLayout(colocarModulo(st.preferencias?.layoutModulos, origen, id, lado))
    }
  }
}

/**
 * Vista previa en miniatura de cómo quedará la ventana si se suelta el panel ahí. Usa la misma cuadrícula que la
 * ventana real (dibujada a tamaño completo y reducida con scale), así que las proporciones son las verdaderas.
 */
export function VistaPreviaDistribucion() {
  const s = useVentana()
  const arrastre = useArrastre()
  const vis = visibles(s)
  if (!arrastre?.destino || arrastre.destino === arrastre.origen || !vis) return null
  const main = document.querySelector('.main')?.getBoundingClientRect()
  if (!main?.width) return null
  const hipotesis = colocarModulo(s.d, arrastre.origen, arrastre.destino, arrastre.lado)
  const p = plantilla(hipotesis, vis, s)
  const ancho = 232
  const escala = ancho / main.width
  return (
    <div className="vista-previa" role="status" aria-live="polite" style={{ width: ancho }}>
      <p className="vp-titulo">Así quedará al soltar</p>
      <div className="vp-marco" style={{ height: main.height * escala }}>
        <div className="vp-cuadricula" style={{ ...p.estilo, width: main.width, height: main.height, transform: `scale(${escala})`, fontSize: 10 / escala }}>
          {vis.map((m) => {
            const c = p.celdas[m]
            if (!c) return null
            return (
              <div key={m} className={`vp-celda ${m === arrastre.origen ? 'movido' : ''}`} style={{ gridColumn: c.columna, gridRow: `${c.fila} / span ${c.filas}`, borderRadius: 6 / escala, borderWidth: 1.5 / escala }}>
                {NOMBRE_MODULO[m]}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Asa de arrastre para la cabecera de un panel. */
export function AsaModulo({ id }: { id: ModuloId }) {
  return (
    <button className="asa-modulo" draggable data-tour="layout"
      aria-label={`Mover ${NOMBRE_MODULO[id]}: arrástralo, o usa las flechas izquierda y derecha para cambiarlo de columna y arriba y abajo para apilarlo`}
      title={`Arrastra para mover ${NOMBRE_MODULO[id]} a un lado, arriba o abajo de otro panel`}
      onDragStart={(e) => {
        e.dataTransfer.setData(TIPO_ARRASTRE, id)
        e.dataTransfer.effectAllowed = 'move'
        const raiz = (e.currentTarget as HTMLElement).closest('[data-modulo]') as HTMLElement | null
        if (raiz) e.dataTransfer.setDragImage(raiz, 40, 24)
        emitir({ origen: id, destino: null, lado: 'izquierda' })
        document.documentElement.dataset.arrastrando = id
      }}
      onDragEnd={() => {
        emitir(null)
        delete document.documentElement.dataset.arrastrando
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        const s = useApp.getState()
        const antes = normalizarDistribucion(s.preferencias?.layoutModulos)
        const despues = moverConTeclado(antes, id, e.key)
        if (JSON.stringify(antes) !== JSON.stringify(despues)) s.setLayout(despues)
        // El asa conserva el foco aunque el panel cambie de lugar
        const asa = e.currentTarget
        requestAnimationFrame(() => asa.focus())
      }}>
      <GripVertical size={15} />
    </button>
  )
}
