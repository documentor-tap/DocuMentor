/**
 * Distribución modular. Kárdex, Fuentes, Estudio y Asistente se acomodan arrastrando el asa de su cabecera.
 * - v2.1: a un lado o al otro de otro panel.
 * - v2.3: también arriba o abajo (paneles apilados en la misma columna). Mientras se arrastra, el panel de destino
 *   marca la mitad donde caerá («Fuentes irá arriba») y una vista previa en miniatura muestra cómo quedará la
 *   ventana al soltar. Con el teclado: asa + flechas (← → cambian de columna, ↑ ↓ apilan).
 * - v2.3: divisores entre paneles para ajustar su ancho y, en una pila, qué tan arriba o abajo queda la división.
 *   Tienen topes: ningún panel se comprime de más y Estudio conserva al menos 400 px.
 * La ventana es una cuadrícula CSS: cada panel recibe su columna y sus filas; no se vuelve a montar al moverlo.
 */
import { useEffect, useLayoutEffect, useState, type CSSProperties, type KeyboardEvent as KE, type PointerEvent as PE } from 'react'
import { GripVertical } from 'lucide-react'
import type { ModuloId } from '@shared/tipos'
import {
  claveColumna, colocarModulo, cuadricula, moverConTeclado, NOMBRE_MODULO, normalizarDistribucion, ordenCss, proporciones,
  type Distribucion, type Lado
} from '@shared/layout'
import { useApp, type TamanosPaneles } from '../store'

const TIPO_ARRASTRE = 'application/x-documentor-modulo'

/** Topes de tamaño (px): por debajo de esto el contenido deja de leerse bien. */
const ANCHO_MINIMO: Record<ModuloId, number> = { kardex: 220, fuentes: 260, estudio: 400, asistente: 240 }
const ANCHO_MAXIMO = 720
/**
 * Alto mínimo de un panel dentro de una pila. Kárdex: cabecera, «Nuevo cuaderno», «Importar», el buscador y al menos
 * un cuaderno reciente; Asistente: cabecera, pestañas y la caja para preguntar. Crece con el tamaño del texto.
 */
const ALTO_MINIMO_BASE: Record<ModuloId, number> = { kardex: 305, asistente: 190, fuentes: 160, estudio: 160 }
const escalaTexto = (): number => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1
const altoMinimo = (m: ModuloId | undefined): number => Math.round((m ? ALTO_MINIMO_BASE[m] : 160) * Math.max(1, escalaTexto()))
const ANCHO_PLEGADO = 60
const ALTO_FRANJA = 56      // panel plegado dentro de una pila: franja horizontal
const PASO_TECLADO = 16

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

/** Alto de la ventana (para calcular la franja de un panel plegado dentro de una pila). */
function useAltoVentana(): number {
  const [alto, setAlto] = useState(window.innerHeight)
  useEffect(() => {
    const h = () => setAlto(window.innerHeight)
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])
  return alto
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
  tamanos: TamanosPaneles
  alto: number
}
function useVentana(): Ventana {
  return {
    d: useApp((s) => s.preferencias?.layoutModulos),
    conCuaderno: useApp((s) => !!s.cuaderno),
    ampliado: useApp((s) => s.ampliado),
    fuentesAbiertas: useApp((s) => s.fuentesAbiertas),
    kardexAbierto: useApp((s) => s.kardexAbierto),
    asistenteAbierto: useApp((s) => s.asistenteAbierto),
    tamanos: useApp((s) => s.tamanosPaneles),
    alto: useAltoVentana()
  }
}

/** Paneles visibles cuando la ventana usa la cuadrícula (con un cuaderno abierto y sin modo ampliado). */
function visibles(s: Ventana): ModuloId[] | null {
  if (!s.conCuaderno || s.ampliado) return null
  return ['kardex', ...(s.fuentesAbiertas ? ['fuentes' as const] : []), 'estudio', 'asistente']
}

const plegado = (m: ModuloId, s: Ventana): boolean => (m === 'kardex' && !s.kardexAbierto) || (m === 'asistente' && !s.asistenteAbierto)

const ANCHO_CSS: Record<ModuloId, string> = { kardex: 'var(--ancho-kardex)', fuentes: 'var(--ancho-fuentes)', asistente: 'var(--ancho-asistente)', estudio: '1fr' }

/**
 * Ancho de una columna. Estudio se estira (mínimo 400 px); las demás van de su mínimo al ancho elegido con el
 * divisor (o al ancho de siempre). Con minmax, si la ventana se achica las columnas ceden hasta su tope.
 */
function anchoColumna(col: ModuloId[], s: Ventana): string {
  if (col.includes('estudio')) return 'minmax(var(--min-estudio, 400px), 1fr)'
  const abiertos = col.filter((m) => !plegado(m, s))
  if (!abiertos.length) return `${ANCHO_PLEGADO}px`
  const minimo = Math.max(...abiertos.map((m) => ANCHO_MINIMO[m]))
  const elegido = s.tamanos.anchos[claveColumna(col)]
  if (elegido) return `minmax(${minimo}px, ${Math.max(minimo, elegido)}px)`
  const unicos = [...new Set(abiertos.map((m) => ANCHO_CSS[m]))]
  return `minmax(${minimo}px, ${unicos.length === 1 ? unicos[0] : `max(${unicos.join(', ')})`})`
}

/**
 * Alturas de cada pila: las elegidas con el divisor y, si hay un panel plegado en la pila, ese panel se vuelve una
 * franja de 56 px y los demás se reparten el resto.
 */
/**
 * Sube a su mínimo los paneles que quedaron por debajo (p. ej. al hacer la ventana más baja) y quita lo que falta a
 * los demás en proporción. Si ni los mínimos caben, reparte en proporción a ellos.
 */
function respetarMinimos(fracciones: number[], minimos: number[]): number[] {
  const sumaMin = minimos.reduce((a, b) => a + b, 0)
  if (sumaMin >= 1) return minimos.map((m) => m / sumaMin)
  let f = [...fracciones]
  for (let vuelta = 0; vuelta < f.length; vuelta++) {
    const bajos = f.map((x, i) => x < minimos[i]! - 1e-6)
    if (!bajos.some(Boolean)) break
    const fijo = f.reduce((a, x, i) => a + (bajos[i] ? minimos[i]! : 0), 0)
    const libres = f.reduce((a, x, i) => a + (bajos[i] ? 0 : x), 0)
    f = f.map((x, i) => (bajos[i] ? minimos[i]! : (x / libres) * (1 - fijo)))
  }
  return f
}

function alturasEfectivas(columnas: Distribucion, s: Ventana): Record<string, number[]> {
  const altoPila = Math.max(300, s.alto - 68)
  const r: Record<string, number[]> = {}
  for (const col of columnas) {
    if (col.length < 2) continue
    const clave = claveColumna(col)
    const guardadas = proporciones(s.tamanos.alturas[clave], col.length)
    const plegados = col.map((m) => plegado(m, s))
    if (!plegados.some(Boolean)) { r[clave] = respetarMinimos(guardadas, col.map((m) => altoMinimo(m) / altoPila)); continue }
    if (plegados.every(Boolean)) { r[clave] = guardadas; continue }
    const franja = ALTO_FRANJA / altoPila
    const resto = 1 - franja * plegados.filter(Boolean).length
    const sumaAbiertos = guardadas.reduce((a, f, i) => a + (plegados[i] ? 0 : f), 0)
    r[clave] = guardadas.map((f, i) => (plegados[i] ? franja : (f / sumaAbiertos) * resto))
  }
  return r
}

function plantilla(d: unknown, vis: ModuloId[], s: Ventana) {
  const columnas = cuadricula(d, vis).columnas
  const c = cuadricula(d, vis, alturasEfectivas(columnas, s))
  return {
    ...c,
    estilo: {
      display: 'grid',
      gridTemplateColumns: c.columnas.map((col) => anchoColumna(col, s)).join(' '),
      gridTemplateRows: c.pistas.map((f) => `minmax(0, ${f}fr)`).join(' ')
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
  'data-franja'?: ''
  onDragOver: (e: React.DragEvent) => void
  onDrop: (e: React.DragEvent) => void
} {
  const s = useVentana()
  const arrastre = useArrastre()
  const general = useApp((st) => st.preferencias?.escalaFuente ?? 1)
  const propia = useApp((st) => (id === 'estudio' || id === 'fuentes' ? st.escalaPanel[id] : 1))
  const vis = visibles(s)
  const p = vis ? plantilla(s.d, vis, s) : null
  const celda = p?.celdas[id]
  const style: CSSProperties = celda ? { gridColumn: celda.columna, gridRow: `${celda.fila} / span ${celda.filas}` } : { order: ordenCss(s.d)[id] }
  // Letra propia del panel (Estudio y Fuentes): todo lo que usa var(--scale) dentro del panel la toma
  if (propia !== 1) (style as Record<string, unknown>)['--scale'] = String(Math.round(general * propia * 1000) / 1000)
  // Plegado dentro de una pila con otros paneles: franja horizontal en lugar de columna angosta
  const columna = p?.columnas.find((c) => c.includes(id))
  const franja = !!columna && columna.length > 1 && plegado(id, s) && columna.some((m) => !plegado(m, s))
  const esDestino = arrastre && arrastre.destino === id && arrastre.origen !== id
  return {
    style,
    'data-modulo': id,
    ...(franja ? { 'data-franja': '' as const } : {}),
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
      <p className="vp-titulo">Vista previa de la distribución</p>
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

interface Caja { left: number; top: number; right: number; bottom: number; width: number; height: number }

interface Divisor {
  clave: string
  tipo: 'ancho' | 'alto'
  estilo: CSSProperties
  etiqueta: string
  valor: number
  /** Ancho: columna que cambia y signo (+1 si crece hacia la derecha). Alto: índice del panel de arriba en la pila. */
  columna: ModuloId[]
  signo: 1 | -1
  indice: number
}

/** Pide medir de nuevo desde fuera (p. ej. en cada movimiento de un divisor). */
let pedirMedida: () => void = () => undefined

/**
 * Mide los paneles (relativo a .main) cada vez que cambian de tamaño. Al cambiar de cuaderno los paneles se vuelven a
 * crear: un MutationObserver vuelve a observar los nuevos (si no, el indicador del divisor se quedaba en su lugar).
 */
function useCajas(dependencias: unknown[]): Record<string, Caja> {
  const [cajas, setCajas] = useState<Record<string, Caja>>({})
  useLayoutEffect(() => {
    const main = document.querySelector('.main') as HTMLElement | null
    if (!main) return
    let cuadro = 0
    const medir = () => {
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(() => {
        const m = main.getBoundingClientRect()
        const r: Record<string, Caja> = { main: { left: 0, top: 0, right: m.width, bottom: m.height, width: m.width, height: m.height } }
        main.querySelectorAll<HTMLElement>(':scope > [data-modulo]').forEach((e) => {
          const b = e.getBoundingClientRect()
          r[e.dataset.modulo!] = { left: b.left - m.left, top: b.top - m.top, right: b.right - m.left, bottom: b.bottom - m.top, width: b.width, height: b.height }
        })
        setCajas(r)
      })
    }
    const ro = new ResizeObserver(medir)
    const observar = () => {
      ro.disconnect()
      ro.observe(main)
      main.querySelectorAll(':scope > [data-modulo]').forEach((e) => ro.observe(e))
      medir()
    }
    const mo = new MutationObserver(observar)
    mo.observe(main, { childList: true })
    main.addEventListener('transitionend', medir)
    pedirMedida = medir
    observar()
    return () => {
      ro.disconnect(); mo.disconnect(); main.removeEventListener('transitionend', medir); cancelAnimationFrame(cuadro)
      pedirMedida = () => undefined
    }
  }, dependencias) // eslint-disable-line react-hooks/exhaustive-deps
  return cajas
}

const nombres = (col: ModuloId[]) => col.map((m) => NOMBRE_MODULO[m]).join(' y ')

/**
 * Divisores para cambiar el tamaño de los paneles: verticales entre columnas (ancho) y horizontales entre paneles
 * apilados (altura). Se arrastran con el mouse o se mueven con las flechas; doble clic regresa al tamaño normal.
 */
export function DivisoresPaneles() {
  const s = useVentana()
  const vis = visibles(s)
  const columnas = vis ? cuadricula(s.d, vis).columnas : []
  const cajas = useCajas([JSON.stringify(columnas), s.kardexAbierto, s.asistenteAbierto, s.fuentesAbiertas, !!vis])
  if (!vis || !cajas.main) return null

  const cajaColumna = (col: ModuloId[]): Caja | null => {
    const bs = col.map((m) => cajas[m]).filter(Boolean) as Caja[]
    if (!bs.length) return null
    const left = Math.min(...bs.map((b) => b.left)), right = Math.max(...bs.map((b) => b.right))
    const top = Math.min(...bs.map((b) => b.top)), bottom = Math.max(...bs.map((b) => b.bottom))
    return { left, right, top, bottom, width: right - left, height: bottom - top }
  }
  const cambiable = (col: ModuloId[] | undefined) => !!col && !col.includes('estudio') && col.some((m) => !plegado(m, s))

  const divisores: Divisor[] = []
  for (let i = 0; i < columnas.length - 1; i++) {
    const a = cajaColumna(columnas[i]!), b = cajaColumna(columnas[i + 1]!)
    if (!a || !b) continue
    // Cambia la columna que no es Estudio: la de la izquierda (crece a la derecha) o la de la derecha (al revés)
    const elegida: [ModuloId[], 1 | -1] | null = cambiable(columnas[i]) ? [columnas[i]!, 1] : cambiable(columnas[i + 1]) ? [columnas[i + 1]!, -1] : null
    if (!elegida) continue
    const [col, signo] = elegida
    const top = Math.min(a.top, b.top), bottom = Math.max(a.bottom, b.bottom)
    divisores.push({
      clave: `v-${i}`, tipo: 'ancho', columna: col, signo, indice: 0, valor: Math.round((signo === 1 ? a : b).width),
      etiqueta: `Ancho de ${nombres(col)}`,
      estilo: { left: (a.right + b.left) / 2, top, height: bottom - top }
    })
  }
  columnas.forEach((col, ci) => {
    for (let j = 0; j < col.length - 1; j++) {
      const a = cajas[col[j]!], b = cajas[col[j + 1]!]
      if (!a || !b || plegado(col[j]!, s) || plegado(col[j + 1]!, s)) continue
      divisores.push({
        clave: `h-${ci}-${j}`, tipo: 'alto', columna: col, signo: 1, indice: j, valor: Math.round(a.height),
        etiqueta: `División entre ${NOMBRE_MODULO[col[j]!]} y ${NOMBRE_MODULO[col[j + 1]!]}`,
        estilo: { top: (a.bottom + b.top) / 2, left: Math.min(a.left, b.left), width: Math.max(a.right, b.right) - Math.min(a.left, b.left) }
      })
    }
  })

  /** Límites del ancho: su mínimo, y lo que Estudio pueda ceder sin bajar de su mínimo. */
  const limitesAncho = (d: Divisor, inicial: number): [number, number] => {
    const minimo = Math.max(...d.columna.filter((m) => !plegado(m, s)).map((m) => ANCHO_MINIMO[m]))
    const estudio = cajas.estudio
    const minEstudio = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--min-estudio')) || ANCHO_MINIMO.estudio
    const maximo = Math.min(ANCHO_MAXIMO, inicial + (estudio ? Math.max(0, estudio.width - minEstudio) : 0))
    return [minimo, Math.max(minimo, maximo)]
  }

  const aplicarAncho = (d: Divisor, px: number, inicial: number, guardar: boolean) => {
    const [min, max] = limitesAncho(d, inicial)
    const st = useApp.getState()
    st.setTamanosPaneles({ anchos: { ...st.tamanosPaneles.anchos, [claveColumna(d.columna)]: Math.round(Math.min(max, Math.max(min, px))) } }, guardar)
  }

  /** Nuevas proporciones de la pila moviendo la división `indice` (el panel de arriba queda con `arriba` px). */
  const aplicarAlto = (d: Divisor, alturas: number[], arriba: number, guardar: boolean) => {
    const j = d.indice
    const par = alturas[j]! + alturas[j + 1]!
    const minArriba = altoMinimo(d.columna[j]), minAbajo = altoMinimo(d.columna[j + 1])
    // Si la ventana es tan baja que no caben los dos mínimos, se reparte en proporción a ellos
    const nueva = par < minArriba + minAbajo
      ? (par * minArriba) / (minArriba + minAbajo)
      : Math.min(par - minAbajo, Math.max(minArriba, arriba))
    const lista = alturas.map((h, i) => (i === j ? nueva : i === j + 1 ? par - nueva : h))
    const total = lista.reduce((a, b) => a + b, 0)
    const st = useApp.getState()
    st.setTamanosPaneles({ alturas: { ...st.tamanosPaneles.alturas, [claveColumna(d.columna)]: lista.map((h) => Math.round((h / total) * 10000) / 10000) } }, guardar)
  }

  // Medidas al momento (no las guardadas): con teclazos seguidos la medida anterior ya no es la actual
  const medida = (m: ModuloId) => document.querySelector(`.main > [data-modulo="${m}"]`)?.getBoundingClientRect()
  const alturasDe = (d: Divisor) => d.columna.map((m) => medida(m)?.height ?? cajas[m]?.height ?? 0)
  const anchoDe = (d: Divisor) => Math.max(...d.columna.map((m) => medida(m)?.width ?? 0), 0) || d.valor

  const restablecer = (d: Divisor) => {
    const st = useApp.getState()
    const clave = claveColumna(d.columna)
    const anchos = { ...st.tamanosPaneles.anchos }
    const alturas = { ...st.tamanosPaneles.alturas }
    if (d.tipo === 'ancho') delete anchos[clave]
    else delete alturas[clave]
    st.setTamanosPaneles({ anchos, alturas })
  }

  const alPresionar = (d: Divisor) => (e: PE<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    el.focus()
    const x0 = e.clientX, y0 = e.clientY
    const inicial = anchoDe(d)
    const alturas = alturasDe(d)
    document.documentElement.dataset.redimensionando = d.tipo
    const aplicar = (ev: PointerEvent, guardar: boolean) => {
      if (d.tipo === 'ancho') aplicarAncho(d, inicial + d.signo * (ev.clientX - x0), inicial, guardar)
      else aplicarAlto(d, alturas, alturas[d.indice]! + (ev.clientY - y0), guardar)
    }
    const mover = (ev: PointerEvent) => { aplicar(ev, false); pedirMedida() }
    const soltar = (ev: PointerEvent) => {
      aplicar(ev, true)
      delete document.documentElement.dataset.redimensionando
      pedirMedida()
      el.blur()   // sin foco: el indicador no se queda encendido después de soltar
      el.removeEventListener('pointermove', mover)
      el.removeEventListener('pointerup', soltar)
      el.removeEventListener('pointercancel', soltar)
    }
    el.addEventListener('pointermove', mover)
    el.addEventListener('pointerup', soltar)
    el.addEventListener('pointercancel', soltar)
  }

  const conTeclado = (d: Divisor) => (e: KE<HTMLDivElement>) => {
    const paso = e.shiftKey ? PASO_TECLADO * 4 : PASO_TECLADO
    if (d.tipo === 'ancho' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const actual = anchoDe(d)
      aplicarAncho(d, actual + d.signo * (e.key === 'ArrowRight' ? paso : -paso), actual, true)
    } else if (d.tipo === 'alto' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault()
      const alturas = alturasDe(d)
      aplicarAlto(d, alturas, alturas[d.indice]! + (e.key === 'ArrowDown' ? paso : -paso), true)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      restablecer(d)
    }
  }

  return (
    <>
      {divisores.map((d) => (
        <div key={d.clave} className={`divisor divisor-${d.tipo}`} style={d.estilo} role="separator" tabIndex={0}
          aria-orientation={d.tipo === 'ancho' ? 'vertical' : 'horizontal'} aria-label={d.etiqueta} aria-valuenow={d.valor}
          aria-valuetext={`${d.valor} píxeles`} data-divisor={d.tipo} data-columna={claveColumna(d.columna)}
          title={`${d.etiqueta}: arrastra para ajustar${d.tipo === 'ancho' ? ' (o flechas ← →)' : ' (o flechas ↑ ↓)'} · doble clic: tamaño normal`}
          onPointerDown={alPresionar(d)} onDoubleClick={() => restablecer(d)} onKeyDown={conTeclado(d)} />
      ))}
    </>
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
