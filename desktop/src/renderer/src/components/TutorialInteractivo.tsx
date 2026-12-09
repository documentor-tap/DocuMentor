/**
 * Tutorial interactivo (v2.1): recorrido con «spotlight» sobre la interfaz real.
 * Cada paso ilumina un elemento marcado con data-tour; si ese elemento no está en pantalla (p. ej. aún no
 * hay cuaderno), el paso se muestra centrado. Se abre solo la primera vez que se usa la v2.1 en el equipo
 * y después desde el botón «Tutorial» de la barra de título o desde la paleta (Ctrl K).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, GraduationCap, X } from 'lucide-react'
import { useApp } from '../store'

interface Paso {
  ancla: string
  titulo: string
  texto: string
  /** Prepara la interfaz antes de mostrar el paso (abrir el kárdex, el asistente…). */
  preparar?: () => void
}

const PASOS: Paso[] = [
  {
    ancla: 'kardex', titulo: 'Kárdex: tus cuadernos',
    texto: 'Aquí están todos tus cuadernos, con la calificación de tu último examen. Crea uno con Ctrl N y búscalos desde aquí. Ctrl B oculta o muestra esta lista.',
    preparar: () => useApp.getState().alternarKardex(true)
  },
  {
    ancla: 'asistente', titulo: 'Asistente de estudio',
    texto: 'Resume tus fuentes, sugiere un título y responde preguntas citando de dónde sacó la respuesta. Tiene su propio panel: Ctrl J lo oculta o lo muestra.',
    preparar: () => { useApp.getState().alternarAsistente(true) }
  },
  {
    ancla: 'agregar-fuentes', titulo: 'Agregar fuentes',
    texto: 'Arrastra .txt, .md o PDF desde el Explorador, elígelos en tu equipo o pega texto. Decide si es la fuente principal o uno de hasta 5 PDF de contexto.'
  },
  {
    ancla: 'herramientas', titulo: 'Herramientas de estudio',
    texto: 'Genera flashcards con repaso por niveles, un examen con justificación de cada respuesta, un mapa mental y una infografía.'
  },
  {
    ancla: 'layout', titulo: 'Acomoda tu espacio',
    texto: 'Para acomodar los paneles (Kárdex, Fuentes, Estudio o Asistente), arrastra los seis puntitos ⠿ que están junto a su título y suéltalos a un lado, arriba o abajo de otro panel: verás marcado dónde caerá y una vista previa de cómo quedará. Con el teclado: selecciona esos puntitos con Tab; las flechas ← → lo cambian de columna y ↑ ↓ lo apilan. Para cambiar su tamaño, arrastra el espacio entre dos paneles. «Restaurar diseño original» los regresa a su lugar y tamaño.'
  },
  {
    ancla: 'perfil', titulo: 'Perfil y nube',
    texto: 'Opcional: crea una cuenta para ver tus cuadernos en todos tus equipos y elige cuáles se respaldan. El botón de estado de arriba (el que tiene un punto de color) te avisa si la IA, el guardado y la nube funcionan bien.'
  }
]

const MARGEN = 8

function rectDe(ancla: string): DOMRect | null {
  const el = document.querySelector<HTMLElement>(`[data-tour="${ancla}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0 ? r : null
}

export function TutorialInteractivo() {
  const abierto = useApp((s) => s.tutorialAbierto)
  const cerrarTutorial = useApp((s) => s.cerrarTutorial)
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const tarjeta = useRef<HTMLDivElement>(null)
  const siguienteRef = useRef<HTMLButtonElement>(null)
  const paso = PASOS[i]

  useEffect(() => { if (abierto) setI(0) }, [abierto])

  // Prepara la interfaz y mide el elemento; vuelve a medir si la ventana cambia de tamaño
  useLayoutEffect(() => {
    if (!abierto) return
    paso.preparar?.()
    let cuadro = requestAnimationFrame(() => {
      cuadro = requestAnimationFrame(() => setRect(rectDe(paso.ancla)))
    })
    const medir = () => setRect(rectDe(paso.ancla))
    window.addEventListener('resize', medir)
    const t = setTimeout(medir, 260)   // tras las transiciones de los paneles
    return () => { cancelAnimationFrame(cuadro); clearTimeout(t); window.removeEventListener('resize', medir) }
  }, [abierto, i, paso])

  useEffect(() => { if (abierto) siguienteRef.current?.focus() }, [abierto, i])

  useEffect(() => {
    if (!abierto) return
    const h = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarTutorial() }
      if (e.key === 'ArrowRight') { e.preventDefault(); setI((v) => Math.min(PASOS.length - 1, v + 1)) }
      if (e.key === 'ArrowLeft') { e.preventDefault(); setI((v) => Math.max(0, v - 1)) }
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [abierto, cerrarTutorial])

  if (!abierto) return null
  const ultimo = i === PASOS.length - 1

  // Posición de la tarjeta: debajo del elemento si cabe; si no, arriba o a un lado; centrada si no hay ancla.
  const ancho = 360
  let estilo: React.CSSProperties = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
  if (rect) {
    const alto = tarjeta.current?.offsetHeight ?? 200
    const izq = Math.min(Math.max(12, rect.left + rect.width / 2 - ancho / 2), window.innerWidth - ancho - 12)
    if (rect.bottom + MARGEN + alto + 16 < window.innerHeight) estilo = { left: izq, top: rect.bottom + MARGEN + 10 }
    else if (rect.top - MARGEN - alto - 16 > 0) estilo = { left: izq, top: rect.top - MARGEN - alto - 10 }
    else if (rect.right + ancho + 24 < window.innerWidth) estilo = { left: rect.right + 16, top: Math.max(12, rect.top) }
    else estilo = { left: Math.max(12, rect.left - ancho - 16), top: Math.max(12, rect.top) }
  }

  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-titulo" aria-describedby="tour-texto">
      {rect ? (
        <div className="tour-foco" aria-hidden="true" style={{
          left: rect.left - MARGEN, top: rect.top - MARGEN, width: rect.width + MARGEN * 2, height: rect.height + MARGEN * 2
        }} />
      ) : <div className="tour-velo" aria-hidden="true" />}
      <div className="tour-tarjeta" ref={tarjeta} style={{ ...estilo, width: ancho }}>
        <header>
          <span className="tour-icono"><GraduationCap size={16} /></span>
          <span className="num tour-n">Paso {i + 1} de {PASOS.length}</span>
          <button className="iconbtn" onClick={cerrarTutorial} aria-label="Cerrar el tutorial"><X size={15} /></button>
        </header>
        <h2 id="tour-titulo">{paso.titulo}</h2>
        <p id="tour-texto">{paso.texto}</p>
        {!rect && <p className="ajuste-nota">Este elemento aparece cuando abres un cuaderno.</p>}
        <footer>
          <span className="tour-puntos" aria-hidden="true">{PASOS.map((_, k) => <i key={k} className={k === i ? 'activo' : ''} />)}</span>
          <span className="spacer" />
          {i > 0 && <button className="btn ghost" onClick={() => setI(i - 1)}><ArrowLeft size={15} />Anterior</button>}
          <button className="btn primary" ref={siguienteRef} onClick={() => (ultimo ? cerrarTutorial() : setI(i + 1))}>
            {ultimo ? 'Terminar' : <>Siguiente<ArrowRight size={15} /></>}
          </button>
        </footer>
      </div>
    </div>
  )
}
