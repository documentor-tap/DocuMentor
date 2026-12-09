/**
 * Doku, la mascota de DocuMentor (v2.3).
 * - Flota sobre la app (position: fixed, 44/56/72 px según Configuración) y se arrastra a cualquier lugar; la posición se recuerda en este equipo.
 *   Doble clic: salta con rebote al siguiente panel (Estudio → Asistente → Kárdex). Con el teclado: flechas para moverlo.
 * - Respira en reposo, se aplasta al hacer clic (con un «pop» sintetizado, sin archivos de audio), sigue el cursor
 *   con los ojos y parpadea cada 3.5–5 s.
 * - Rebota con signos «?» mientras la IA trabaja; al terminar muestra «!» y se alegra. Se alegra con una racha de
 *   3 aciertos, se pone triste con una respuesta incorrecta, se asusta (gotas de sudor) mientras lo arrastras o si
 *   ocurre un error, y se duerme tras 2 minutos sin actividad. Parpadea con cualquier ánimo (también triste).
 * Se oculta o cambia de tamaño desde Configuración → Diseño. Respeta «reducir movimiento» del sistema.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { useApp } from '../../store'
import { CAPAS, OJOS, recorridoOjos } from './sprites'
import { escucharDoku } from './eventos'

/** Tamaño actual (Configuración → Diseño → Doku): 44, 56 o 72 px. Se lee al calcular límites fuera de React. */
let tamano = 56
const CLAVE_POSICION = 'dm-doku-pos'
const MARGEN = 8
const AFK_MS = 2 * 60 * 1000
const RACHA = 3

/** Ánimo de Doku; el parpadeo va aparte para que también parpadee triste o asustado. */
type Expresion = 'normal' | 'feliz' | 'dormido' | 'triste' | 'asustado' | 'sorpresa'
interface Punto { x: number; y: number }

const limitar = (p: Punto): Punto => ({
  x: Math.round(Math.min(Math.max(MARGEN, p.x), window.innerWidth - tamano - MARGEN)),
  y: Math.round(Math.min(Math.max(MARGEN + 46, p.y), window.innerHeight - tamano - MARGEN))
})

/** Esquina inferior derecha de cada panel visible, en el orden en que Doku salta entre ellos. */
function anclas(): Punto[] {
  return ['.col.estudio', '.col.asistente', '.col.kardex', '.col.fuentes']
    .map((sel) => document.querySelector(sel)?.getBoundingClientRect())
    .filter((r): r is DOMRect => !!r && r.width > tamano * 1.5)
    .map((r) => limitar({ x: r.right - tamano - 16, y: r.bottom - tamano - 16 }))
}

function posicionInicial(): Punto {
  try {
    const g = JSON.parse(localStorage.getItem(CLAVE_POSICION) ?? 'null')
    if (g && Number.isFinite(g.fx) && Number.isFinite(g.fy)) return limitar({ x: g.fx * window.innerWidth, y: g.fy * window.innerHeight })
  } catch { /* posición dañada: se usa la predeterminada */ }
  // Mientras no se conozca el Kárdex: esquina inferior izquierda (luego se acomoda en el Kárdex, ver lugarInicial)
  return limitar({ x: 28, y: window.innerHeight - tamano - 28 })
}

/** Lugar de la primera vez: esquina inferior derecha del Kárdex, donde no tapa botones, texto ni avisos. */
function lugarInicial(): Punto | null {
  const r = document.querySelector('.col.kardex:not(.plegado)')?.getBoundingClientRect()
  return r && r.width > tamano * 2 ? limitar({ x: r.right - tamano - 20, y: r.bottom - tamano - 16 }) : null
}

function recordar(p: Punto): void {
  try { localStorage.setItem(CLAVE_POSICION, JSON.stringify({ fx: p.x / window.innerWidth, fy: p.y / window.innerHeight })) } catch { /* nada */ }
}

/** «Pop» suave sintetizado con Web Audio: una nota que cae rápido, sin archivos mp3. */
let audio: AudioContext | null = null
function sonarPop(): void {
  try {
    audio ??= new AudioContext()
    const t = audio.currentTime
    const osc = audio.createOscillator()
    const vol = audio.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(620, t)
    osc.frequency.exponentialRampToValueAtTime(170, t + 0.14)
    vol.gain.setValueAtTime(0.0001, t)
    vol.gain.exponentialRampToValueAtTime(0.07, t + 0.012)
    vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
    osc.connect(vol).connect(audio.destination)
    osc.start(t)
    osc.stop(t + 0.2)
  } catch { /* sin audio disponible */ }
}

export function Doku() {
  const visible = useApp((s) => s.dokuVisible)
  tamano = useApp((s) => s.dokuTamano)
  const sonido = useApp((s) => s.dokuSonido)
  const pensando = useApp((s) => !!s.consultaAsistente || !!s.generando)

  const [pos, setPos] = useState<Punto>(posicionInicial)
  const [expresion, setExpresion] = useState<Expresion>('normal')
  const [parpadeando, setParpadeando] = useState(false)
  const [apachurrado, setApachurrado] = useState(false)
  const [arrastrando, setArrastrando] = useState(false)
  const [deslizando, setDeslizando] = useState(false)
  const raiz = useRef<HTMLButtonElement>(null)
  const pupila = useRef<HTMLImageElement>(null)
  /** Hacia dónde miran las pupilas: se conserva al volver a dibujarlas (tras parpadear o cambiar de ánimo). */
  const mirada = useRef('')
  const arrastre = useRef<{ dx: number; dy: number; x0: number; y0: number; movido: boolean } | null>(null)
  const ultimaActividad = useRef(Date.now())
  const racha = useRef(0)
  const temporizadorFeliz = useRef<number | undefined>(undefined)
  const expresionRef = useRef(expresion)
  expresionRef.current = expresion

  /** Muestra un ánimo por un rato y vuelve a la normalidad (si nada lo cambió mientras tanto). */
  const sentir = useCallback((animo: Expresion, ms: number, despues?: () => void) => {
    window.clearTimeout(temporizadorFeliz.current)
    setExpresion(animo)
    temporizadorFeliz.current = window.setTimeout(() => {
      setExpresion((e) => (e === animo ? 'normal' : e))
      despues?.()
    }, ms)
  }, [])
  const alegrarse = useCallback(() => sentir('feliz', 1600), [sentir])

  // Al cambiar el tamaño de la ventana (o el de Doku), no se queda fuera de la pantalla
  useEffect(() => {
    // Si tuvo que recorrerse para caber, se guarda el lugar nuevo (si no, al recargar volvería al anterior)
    const h = () => setPos((p) => {
      const n = limitar(p)
      if (n.x !== p.x || n.y !== p.y) recordar(n)
      return n
    })
    h()
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [tamano])

  // Ojos que siguen al cursor (sin volver a dibujar el componente) y registro de actividad para el modo AFK
  useEffect(() => {
    if (!visible) return
    let cuadro = 0
    const mover = (e: MouseEvent) => {
      ultimaActividad.current = Date.now()
      if (expresionRef.current === 'dormido') setExpresion('normal')
      if (cuadro) return
      cuadro = requestAnimationFrame(() => {
        cuadro = 0
        const r = raiz.current?.getBoundingClientRect()
        if (!r || !pupila.current) return
        const cx = r.left + r.width / 2, cy = r.top + r.height * OJOS.centroY
        const dx = e.clientX - cx, dy = e.clientY - cy
        const d = Math.hypot(dx, dy) || 1
        const max = recorridoOjos(Math.atan2(dy, dx)) * 0.9 * tamano * Math.min(1, d / 120)
        mirada.current = `translate(${((dx / d) * max).toFixed(2)}px, ${((dy / d) * max).toFixed(2)}px)`
        pupila.current.style.transform = mirada.current
      })
    }
    const actividad = () => {
      ultimaActividad.current = Date.now()
      if (expresionRef.current === 'dormido') setExpresion('normal')
    }
    window.addEventListener('mousemove', mover, { passive: true })
    window.addEventListener('keydown', actividad)
    window.addEventListener('wheel', actividad, { passive: true })
    const afk = window.setInterval(() => {
      if (Date.now() - ultimaActividad.current >= AFK_MS && expresionRef.current === 'normal') setExpresion('dormido')
    }, 5000)
    return () => {
      cancelAnimationFrame(cuadro)
      window.removeEventListener('mousemove', mover)
      window.removeEventListener('keydown', actividad)
      window.removeEventListener('wheel', actividad)
      window.clearInterval(afk)
    }
  }, [visible])

  // Parpadeo automático cada 3.5 a 5 segundos, durante 140 ms
  useEffect(() => {
    if (!visible) return
    let t = 0
    const programar = () => {
      t = window.setTimeout(() => {
        if (expresionRef.current !== 'dormido' && expresionRef.current !== 'feliz') {
          setParpadeando(true)
          window.setTimeout(() => setParpadeando(false), 140)
        }
        programar()
      }, 3500 + Math.random() * 1500)
    }
    programar()
    return () => window.clearTimeout(t)
  }, [visible])

  // Eventos de estudio: racha de aciertos y respuestas listas
  useEffect(() => escucharDoku((e) => {
    ultimaActividad.current = Date.now()
    if (e === 'base') {
      // Olvida el lugar elegido y se desliza a la esquina del Kárdex (cuando los paneles ya se acomodaron)
      try { localStorage.removeItem(CLAVE_POSICION) } catch { /* nada */ }
      window.setTimeout(() => {
        const p = lugarInicial()
        if (!p) return
        setDeslizando(true)
        setPos(p)
        window.setTimeout(() => setDeslizando(false), 650)
      }, 150)
      return
    }
    if (e === 'fallo') { racha.current = 0; sentir('triste', 1500); return }
    if (e === 'error') { sentir('asustado', 1600); return }
    if (e === 'acierto') {
      racha.current += 1
      if (racha.current < RACHA) return
      racha.current = 0
      alegrarse()
      return
    }
    // Listo: primero «!» de sorpresa y luego feliz
    sentir('sorpresa', 450, alegrarse)
  }), [alegrarse, sentir])

  useEffect(() => () => window.clearTimeout(temporizadorFeliz.current), [])

  // Mientras el usuario no lo haya movido (sin lugar guardado), Doku sigue la esquina del Kárdex: el Kárdex cambia
  // de alto al abrir un cuaderno (el Asistente aparece debajo) o al ajustar la división
  useEffect(() => {
    if (!visible) return
    const seguir = () => {
      if (localStorage.getItem(CLAVE_POSICION) || arrastre.current) return
      const p = lugarInicial()
      if (p) setPos((a) => (a.x === p.x && a.y === p.y ? a : p))
    }
    seguir()
    const t = window.setInterval(seguir, 400)
    return () => window.clearInterval(t)
  }, [visible])

  if (!visible) return null

  const apachurrar = () => {
    setApachurrado(true)
    window.setTimeout(() => setApachurrado(false), 170)
    if (sonido) sonarPop()
    alegrarse()
  }

  const alPresionar = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    arrastre.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y, x0: e.clientX, y0: e.clientY, movido: false }
  }
  const alMover = (e: PointerEvent<HTMLButtonElement>) => {
    const a = arrastre.current
    if (!a) return
    if (!a.movido && Math.hypot(e.clientX - a.x0, e.clientY - a.y0) < 4) return
    if (!a.movido) { a.movido = true; setArrastrando(true); setDeslizando(false) }
    setPos(limitar({ x: e.clientX - a.dx, y: e.clientY - a.dy }))
  }
  const alSoltar = (e: PointerEvent<HTMLButtonElement>) => {
    const a = arrastre.current
    arrastre.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    if (!a) return
    if (a.movido) { setArrastrando(false); setPos((p) => { recordar(p); return p }) }
    else apachurrar()
  }

  /** Doble clic: salta con rebote a la esquina del siguiente panel. */
  const saltarDePanel = () => {
    const lista = anclas()
    if (!lista.length) return
    const actual = lista.findIndex((p) => Math.hypot(p.x - pos.x, p.y - pos.y) < 24)
    const destino = lista[(actual + 1) % lista.length]!
    setDeslizando(true)
    setPos(destino)
    recordar(destino)
    window.setTimeout(() => setDeslizando(false), 650)
  }

  const conTeclado = (e: KeyboardEvent<HTMLButtonElement>) => {
    const paso = e.shiftKey ? 64 : 16
    const d: Record<string, Punto> = { ArrowLeft: { x: -paso, y: 0 }, ArrowRight: { x: paso, y: 0 }, ArrowUp: { x: 0, y: -paso }, ArrowDown: { x: 0, y: paso } }
    const m = d[e.key]
    if (!m) return
    e.preventDefault()
    const nueva = limitar({ x: pos.x + m.x, y: pos.y + m.y })
    setPos(nueva)
    recordar(nueva)
  }

  // Mientras lo arrastras se asusta (gotas de sudor); al soltarlo vuelve a su ánimo
  const animo: Expresion = arrastrando ? 'asustado' : expresion
  const ojosAbiertos = animo !== 'feliz' && animo !== 'dormido' && !parpadeando
  const triste = animo === 'triste'
  const conSignos = pensando && animo !== 'dormido' && animo !== 'sorpresa'
  const clases = ['doku', `doku-${animo}`, parpadeando ? 'doku-parpadeo' : '', pensando && animo !== 'dormido' ? 'doku-pensando' : '',
    apachurrado ? 'doku-apachurrado' : '', arrastrando ? 'doku-arrastrando' : '', deslizando ? 'doku-deslizando' : ''].filter(Boolean).join(' ')
  const estilo = { '--doku': `${tamano}px`, transform: `translate3d(${pos.x}px, ${pos.y}px, 0)` } as CSSProperties

  return (
    <button ref={raiz} type="button" className={clases} style={estilo} data-doku data-tour="doku"
      aria-label="Doku, la mascota. Arrástralo para moverlo, doble clic para cambiarlo de panel o flechas del teclado."
      title={expresion === 'dormido' ? 'Doku está dormido · muévete para despertarlo' : 'Doku · arrástrame o haz doble clic'}
      onPointerDown={alPresionar} onPointerMove={alMover} onPointerUp={alSoltar} onPointerCancel={alSoltar}
      onDoubleClick={saltarDePanel} onKeyDown={conTeclado}
      onClick={(e) => { if (e.detail === 0) apachurrar() /* Enter o Espacio */ }}>
      <span className="doku-cuerpo">
        <span className="doku-respira">
          <img src={triste ? CAPAS.baseTriste : CAPAS.base} alt="" draggable={false} className="doku-capa" style={{ zIndex: 1 }} />
          {ojosAbiertos && <>
            <img src={CAPAS.cuenca} alt="" draggable={false} className="doku-capa" style={{ zIndex: 2 }} />
            {/* La cuenca recorta a la pupila: aunque se mueva, nunca sale del ojo */}
            <span className="doku-capa doku-mascara-ojos" style={{ zIndex: 3, maskImage: `url("${CAPAS.cuenca}")`, WebkitMaskImage: `url("${CAPAS.cuenca}")` }}>
              <img ref={pupila} src={animo === 'asustado' ? CAPAS.pupilaAsustado : CAPAS.pupila} alt="" draggable={false} className="doku-capa doku-pupila" style={{ transform: mirada.current || undefined }} />
            </span>
            <img src={triste ? CAPAS.contornoTriste : CAPAS.contorno} alt="" draggable={false} className="doku-capa" style={{ zIndex: 4 }} />
          </>}
          {parpadeando && animo !== 'feliz' && animo !== 'dormido' &&
            <img src={triste ? CAPAS.caraTriste : CAPAS.parpadeo} alt="" draggable={false} className="doku-capa" style={{ zIndex: 5 }} />}
          {animo === 'feliz' && <img src={CAPAS.feliz} alt="" draggable={false} className="doku-capa" style={{ zIndex: 5 }} />}
          {animo === 'dormido' && <img src={CAPAS.dormido} alt="" draggable={false} className="doku-capa" style={{ zIndex: 5 }} />}
        </span>
        {animo === 'feliz' && <>
          <img src={CAPAS.efectoFeliz1} alt="" draggable={false} className="doku-capa doku-efecto doku-efecto-1" />
          <img src={CAPAS.efectoFeliz2} alt="" draggable={false} className="doku-capa doku-efecto doku-efecto-2" />
        </>}
        {animo === 'dormido' && <img src={CAPAS.efectoDormido} alt="" draggable={false} className="doku-capa doku-efecto doku-zzz" />}
        {triste && <img src={CAPAS.efectoTriste} alt="" draggable={false} className="doku-capa doku-efecto doku-efecto-triste" />}
        {animo === 'asustado' && <>
          <img src={CAPAS.gota1} alt="" draggable={false} className="doku-capa doku-efecto doku-gota doku-gota-1" />
          <img src={CAPAS.gota2} alt="" draggable={false} className="doku-capa doku-efecto doku-gota doku-gota-2" />
          <img src={CAPAS.gota3} alt="" draggable={false} className="doku-capa doku-efecto doku-gota doku-gota-3" />
        </>}
        {conSignos && <>
          <img src={CAPAS.interrogacion1} alt="" draggable={false} className="doku-capa doku-efecto doku-signo doku-signo-1" />
          <img src={CAPAS.interrogacion2} alt="" draggable={false} className="doku-capa doku-efecto doku-signo doku-signo-2" />
        </>}
        {animo === 'sorpresa' && <img src={CAPAS.sorpresa} alt="" draggable={false} className="doku-capa doku-efecto doku-signo-sorpresa" />}
      </span>
    </button>
  )
}
